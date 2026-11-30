import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, resolve } from 'node:path'
import { buildSnapshot } from './buildSnapshot.js'
import { loadConfig } from './config.js'

// Standalone HTTP server for AWS ECS Express Gateway Service:
//   - GET /healthz         liveness check for ALB (no upstream calls)
//   - GET /api/snapshot    cached snapshot JSON (in-process SWR + s-maxage=60)
//   - GET /*               static Vite build from dist/ with SPA fallback

const PORT = Number(process.env.PORT ?? 8080)
const HOST = process.env.HOST ?? '0.0.0.0'
const DIST_DIR = resolve(process.env.DIST_DIR ?? join(process.cwd(), 'dist'))

const FRESH_MS = 60_000
const STALE_MS = 300_000

interface SnapshotCache {
  body: string
  fetchedAt: number
}

let cached: SnapshotCache | null = null
let inflight: Promise<SnapshotCache> | null = null

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
}

function refreshSnapshot(): Promise<SnapshotCache> {
  if (!inflight) {
    inflight = buildSnapshot()
      .then((snapshot) => {
        const entry: SnapshotCache = {
          body: JSON.stringify(snapshot),
          fetchedAt: Date.now(),
        }
        cached = entry
        return entry
      })
      .finally(() => {
        inflight = null
      })
  }
  return inflight
}

async function handleSnapshot(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const now = Date.now()
  if (cached) {
    const age = now - cached.fetchedAt
    if (age < FRESH_MS) {
      sendJson(res, 200, cached.body, 'public, max-age=0, s-maxage=60, stale-while-revalidate=300', 'HIT', req.method === 'HEAD')
      return
    }
    if (age < FRESH_MS + STALE_MS) {
      // Serve stale immediately and refresh in the background so viewers never wait.
      void refreshSnapshot().catch((err) => {
        console.error('snapshot: background refresh failed', err)
      })
      sendJson(res, 200, cached.body, 'public, max-age=0, s-maxage=60, stale-while-revalidate=300', 'STALE', req.method === 'HEAD')
      return
    }
  }

  try {
    const fresh = await refreshSnapshot()
    sendJson(res, 200, fresh.body, 'public, max-age=0, s-maxage=60, stale-while-revalidate=300', 'MISS', req.method === 'HEAD')
  } catch (err) {
    console.error('snapshot: build failed', err)
    if (cached) {
      sendJson(res, 200, cached.body, 'public, max-age=0, s-maxage=15', 'STALE-ERR', req.method === 'HEAD')
      return
    }
    sendJson(
      res,
      502,
      JSON.stringify({ error: 'The analytics service did not answer. Try again shortly.' }),
      'no-store',
      'ERR',
      req.method === 'HEAD',
    )
  }
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: string,
  cacheControl: string,
  cacheStatus: string,
  headOnly: boolean,
): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl,
    'X-Snapshot-Cache': cacheStatus,
    'Content-Length': Buffer.byteLength(body),
  })
  res.end(headOnly ? undefined : body)
}

function serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string): void {
  const headOnly = req.method === 'HEAD'
  let decodedPath: string
  try {
    decodedPath = decodeURIComponent(pathname)
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('bad request')
    return
  }

  const relative = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '')
  let filePath = resolve(DIST_DIR, relative)
  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('forbidden')
    return
  }

  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    // Missing hashed asset returns 404; navigation routes fall back to SPA index.html.
    if (decodedPath.startsWith('/assets/')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end('not found')
      return
    }
    filePath = join(DIST_DIR, 'index.html')
    if (!existsSync(filePath)) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end('dashboard build missing')
      return
    }
  }

  const stat = statSync(filePath)
  const ext = extname(filePath).toLowerCase()
  const contentType = MIME[ext] ?? 'application/octet-stream'
  const cacheControl = decodedPath.startsWith('/assets/')
    ? 'public, max-age=31536000, immutable'
    : 'public, max-age=0, must-revalidate'

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Cache-Control': cacheControl,
  })
  if (headOnly) {
    res.end()
    return
  }
  const stream = createReadStream(filePath)
  stream.on('error', (err) => {
    console.error('static: stream error', err)
    if (!res.headersSent) res.writeHead(500)
    res.end()
  })
  stream.pipe(res)
}

const server = createServer((req, res) => {
  const method = req.method ?? 'GET'
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' })
    res.end('method not allowed')
    return
  }

  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)

  if (url.pathname === '/healthz') {
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Length': 2,
    })
    res.end(method === 'HEAD' ? undefined : 'ok')
    return
  }

  if (url.pathname === '/api/snapshot') {
    void handleSnapshot(req, res)
    return
  }

  serveStatic(req, res, url.pathname)
})

const cfg = loadConfig()
server.listen(PORT, HOST, () => {
  console.log(
    `arch-transparency-dashboard listening on http://${HOST}:${PORT} (network=${cfg.network}, analytics=${cfg.analyticsBaseUrl})`,
  )
  // Warm snapshot cache in background on boot so the first viewer hits warm data.
  void refreshSnapshot().catch((err) => {
    console.warn('snapshot: initial warmup failed (will retry on request)', err)
  })
})

function shutdown(signal: string): void {
  console.log(`received ${signal}, closing server`)
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
