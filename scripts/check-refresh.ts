import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { fetchAnalytics } from '../server/analytics.js'
import { buildSnapshot } from '../server/buildSnapshot.js'
import { client, HttpError } from '../server/http.js'
import { shareRefresh } from '../server/refresh.js'
import { analytics, config, NOW } from './fixtures/world.js'

// Never connect to the network, including when testing retries or timeouts.
let calls = 0
let active = 0
let peak = 0
let failAt = 1
globalThis.fetch = async (input) => {
  const path = new URL(String(input)).pathname
  const n = ++calls
  peak = Math.max(peak, ++active)
  await setImmediate()
  active--
  if (n === failAt) return new Response(null, { status: 503 })
  if (path === '/v1/programs') return new Response(null, { status: 404 })
  return Response.json({ data_revision: 38, pools: [], markets: [], vaults: [], points: [] })
}

const run = () => fetchAnalytics(client(config.analyticsBaseUrl, 2), config, NOW)
for (const at of [1, 10]) {
  calls = 0
  failAt = at
  await assert.rejects(run, (err) => err instanceof HttpError && err.status === 503)
  for (let i = 0; i < 20; i++) await setImmediate()
  assert.equal(calls, at, 'queued calls must stop when a required read fails')
}
calls = 0
failAt = 0
const healthy = await run()
assert.equal(healthy.programs, null, 'an optional 404 must not stop the snapshot')
assert.equal(calls, 16)
assert.equal(peak, 1)
let time = 0
const refresh = shareRefresh(run, () => time)
calls = 0
failAt = 1
const attempts = await Promise.allSettled(Array.from({ length: 40 }, refresh))
assert.ok(attempts.every((result) => result.status === 'rejected'))
assert.equal(calls, 1)
for (time = 1_000; time < 60_000; time += 1_000) await assert.rejects(refresh, HttpError)
assert.equal(calls, 1)
const [first, second] = await Promise.all([refresh(), refresh()])
assert.equal(first, second)
assert.equal(calls, 17, 'only one successful refresh after cooldown')

// Exercise the real snapshot builder with the optional report timing out.
// A failure here must neither break the core page nor start another batch.
const paths: string[] = []
globalThis.fetch = async (input) => {
  const url = new URL(String(input))
  if (url.origin === 'https://explorer.example') return new Response(null, { status: 503 })
  assert.equal(url.origin, config.analyticsBaseUrl)
  paths.push(url.pathname)
  switch (url.pathname) {
    case '/v1/version': return Response.json(analytics.version)
    case '/v1/sync-status': return Response.json(analytics.sync)
    case '/v1/pools': return Response.json({ pools: analytics.pools })
    case '/v1/markets': return Response.json({ markets: analytics.markets })
    case '/v1/vaults': return Response.json({ vaults: analytics.vaults })
    case '/v1/protocol/lending': return Response.json(analytics.lending)
    case '/v1/lending/positions': return Response.json(analytics.loanBook)
    case '/v1/protocol/users': return Response.json(analytics.protocolUsers)
    case '/v1/programs': return new Response(null, { status: 404 })
    case '/v1/prime-transparency': throw new DOMException('fixture timeout', 'TimeoutError')
    default: return Response.json({ points: [] })
  }
}
const snapshot = await buildSnapshot({
  ...config, perpsBaseUrl: null, archRpcUrl: null, theyaApiBaseUrl: config.analyticsBaseUrl,
}, NOW)
assert.equal(paths.at(-1), '/v1/prime-transparency')
assert.equal(paths.filter((path) => path === '/v1/prime-transparency').length, 1)
assert.ok(paths.some((path) => path.endsWith('/curve')))
assert.equal(snapshot.lend.markets.length, analytics.markets.length)
assert.deepEqual(snapshot.meta.degraded, ['explorer', 'theya'])
console.log('Refresh checks passed')
