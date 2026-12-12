import type { GetJson } from './http.js'

// Daily perps volume from the engine's daily candles (`GET /v2/candles?interval=1d`),
// which state the value traded in each market's day, counted from the engine's
// permanent fill record with a cross between two accounts counted once.

/** A daily candle as the engine states it; only its start and the value traded are read. */
interface RawDailyCandle {
  /** Day start, Unix ms. */
  t: number
  /** Collateral atoms traded in the day; absent where the engine holds no whole count of the day's fills. */
  v?: number | null
}

export const DAY_MS = 86_400_000
/** The most candles one read returns (`CANDLES_MAX` in `perps/crates/server/src/api.rs`), and so the most days kept per market. */
export const DAYS_KEPT = 1_000
/** The days a market that traded in the last 24 hours can still add to: today and yesterday. Earlier days are closed. */
const OPEN_DAYS = 2

/** Day start (Unix ms) and collateral atoms traded across every market that day, oldest first; null where some market's count of the day is not whole. */
export type DailyVolume = [dayMs: number, atoms: number | null][]

export interface VolumeMarket {
  market: number
  volume_24h?: number | null
}

export type DailyVolumeReader = (get: GetJson, markets: VolumeMarket[]) => Promise<DailyVolume | null>

/**
 * Keeps each market's daily volume between snapshots: a market's history is read
 * once, then only markets whose 24-hour volume is not zero are reread, for their
 * open days. Null until every listed market's history has been read, so a day's
 * total is never short a market.
 */
export function dailyVolumeReader(): DailyVolumeReader {
  const byMarket = new Map<number, Map<number, number | null>>()

  return async (get, markets) => {
    await Promise.all(
      markets.map(async (m) => {
        const known = byMarket.get(m.market)
        if (known && m.volume_24h === 0) return
        const limit = known ? OPEN_DAYS : DAYS_KEPT
        const candles = await get<RawDailyCandle[]>(`/v2/candles?market=${m.market}&interval=1d&limit=${limit}`).catch(
          () => null,
        )
        if (!candles) return
        const days = known ?? new Map<number, number | null>()
        for (const c of candles) days.set(c.t, c.v ?? null)
        const oldest = [...days.keys()].sort((a, b) => a - b).slice(0, Math.max(0, days.size - DAYS_KEPT))
        for (const t of oldest) days.delete(t)
        byMarket.set(m.market, days)
      }),
    )
    if (markets.some((m) => !byMarket.has(m.market))) return null
    return sumDays(byMarket.values())
  }
}

/** Totals the markets' days, from the first day anything traded to the last day read, with the days between filled. */
function sumDays(markets: Iterable<Map<number, number | null>>): DailyVolume {
  const totals = new Map<number, number | null>()
  for (const days of markets) {
    for (const [t, atoms] of days) {
      const sofar = totals.has(t) ? totals.get(t)! : 0
      totals.set(t, sofar === null || atoms === null ? null : sofar + atoms)
    }
  }
  const starts = [...totals.keys()].sort((a, b) => a - b)
  const first = starts.find((t) => totals.get(t) !== 0)
  if (first === undefined) return []
  const last = starts[starts.length - 1]
  const out: DailyVolume = []
  for (let t = first; t <= last; t += DAY_MS) out.push([t, totals.has(t) ? totals.get(t)! : 0])
  return out
}
