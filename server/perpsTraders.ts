import type { PerpsTraders } from '../src/data/perps.js'
import type { GetJson } from './http.js'
import { DAY_MS } from './perpsVolume.js'

// How many wallets traded perps each UTC day, from the Arch Prime rewards service
// (`GET /v1/perps/traders`), which copies every fill of the perps engine's permanent
// record. The engine's own API states no count of wallets by day, and the analytics
// service sees only what reaches the chain, while perps trades match off it.

export interface RawPerpsTraders {
  /** Wallets with a fill, all-time. */
  wallets: number
  /** Oldest first; a UTC day nothing filled is left out. */
  daily: { day: string; wallets: number }[]
  /** Before this every fill the engine made is counted; null while the counts may be short. */
  read_through: string | null
}

export const PERPS_TRADERS_PATH = '/v1/perps/traders'

/** Null where the service does not answer, or does not serve the route yet: the figure is one panel, not the perps section. */
export const fetchPerpsTraders = (get: GetJson): Promise<RawPerpsTraders | null> =>
  get<RawPerpsTraders>(PERPS_TRADERS_PATH).catch((err: unknown) => {
    console.error('snapshot: perps traders were not read', err)
    return null
  })

/** The days with the ones between them filled with zero; null while the service's counts may be short. */
export function buildPerpsTraders(raw: RawPerpsTraders | null): PerpsTraders | null {
  if (!raw || raw.read_through === null) return null
  const counts = new Map(raw.daily.map((d) => [Date.parse(d.day), d.wallets]))
  const starts = [...counts.keys()].sort((a, b) => a - b)
  const daily: PerpsTraders['daily'] = []
  for (let t = starts[0]; t <= starts[starts.length - 1]; t += DAY_MS) {
    daily.push({ date: new Date(t).toISOString().slice(0, 10), wallets: counts.get(t) ?? 0 })
  }
  return { total: raw.wallets, read_through: raw.read_through, daily }
}
