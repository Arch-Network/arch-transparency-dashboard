import type { Snapshot } from '../data/snapshot'

/** One UTC day of trading, perps beside the two spot venues. */
export interface TradingDay {
  date: string
  pool_usd: number
  /** Null on every row where this analytics build does not serve PropAMM fills. */
  propamm_usd: number | null
  /** Zero before perps opened; null on a day the engine holds no whole count of. */
  perps_usd: number | null
}

export interface TradingVolume {
  days: TradingDay[]
  /** Pool swaps and PropAMM fills, to date. */
  spot_cum_usd: number
  /** Perps notional to date, over the days counted; null while the engine's daily record is unread. */
  perps_cum_usd: number | null
  /** Whether every perps day since the first is counted. */
  perps_whole: boolean
  /** Everything read, to date. */
  cum_usd: number
  /** Every venue over a rolling 24 hours; null while perps count in the total but their 24-hour volume is unread. */
  last_24h_usd: number | null
}

/** Trading on every venue. Spot comes from analytics and perps from the engine,
 * so either can hold a day the other has not reached at midnight UTC. */
export function tradingVolume({ overview, series, perps }: Pick<Snapshot, 'overview' | 'series' | 'perps'>): TradingVolume {
  const perpsDays = perps?.volume_daily?.length ? perps.volume_daily : null
  const spot = new Map(series.volume_daily.map((d) => [d.date, d]))
  const traded = new Map(perpsDays?.map((d) => [d.date, d.volume_usd]))
  const opened = perpsDays?.[0].date
  const servesPropAmm = overview.propamm_volume_cum_usd !== null
  const dates = [...new Set([...spot.keys(), ...traded.keys()])].sort()

  const perpsCum = perpsDays && perpsDays.reduce((total, d) => total + (d.volume_usd ?? 0), 0)
  const perps24h = perps?.volume_24h_usd ?? null
  return {
    days: dates.map((date) => ({
      date,
      pool_usd: spot.get(date)?.pool_usd ?? 0,
      propamm_usd: servesPropAmm ? (spot.get(date)?.propamm_usd ?? 0) : null,
      perps_usd: opened && date >= opened ? (traded.get(date) ?? null) : 0,
    })),
    spot_cum_usd: overview.volume_cum_usd,
    perps_cum_usd: perpsCum,
    perps_whole: perpsDays !== null && perpsDays.every((d) => d.volume_usd !== null),
    cum_usd: overview.volume_cum_usd + (perpsCum ?? 0),
    last_24h_usd:
      perpsCum === null ? overview.volume_24h_usd : perps24h === null ? null : overview.volume_24h_usd + perps24h,
  }
}

export type Venue = 'all' | 'perps' | 'spot'

/** The days with the venues chosen and a running total of just those; an uncounted day adds nothing to it. */
export function venueDays(days: TradingDay[], venue: Venue): (TradingDay & { cumulative_usd: number })[] {
  let total = 0
  return days.map((d) => {
    if (venue !== 'perps') total += d.pool_usd + (d.propamm_usd ?? 0)
    if (venue !== 'spot') total += d.perps_usd ?? 0
    return { ...d, cumulative_usd: total }
  })
}
