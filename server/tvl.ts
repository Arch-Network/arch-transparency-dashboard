import type { AnalyticsData } from './analytics.js'
import { dayApart, levelByDay, numOrNull, pctChange } from './series.js'

// Locked value as analytics' protocol chart serves it: components that add to
// the total with no asset counted twice, each bucket its closing state.

/** The components always counted (analytics' `tvl` metric). */
export const TVL_COLUMNS = ['swap_liquidity_usd', 'lend_available_usd', 'vault_assets_usd'] as const

/** The cash and coins in perps accounts, counted under `tvlCountsPerps`. An
 * older analytics build does not serve it. Null while something held there has
 * no price. */
const PERPS_COLUMN = 'perps_collateral_usd'

const servesPerps = (a: AnalyticsData): boolean =>
  [a.tvlDaily, a.tvlHourly].every((rows) => rows.some((row) => PERPS_COLUMN in row))

/** Locked value by product at one hour. */
export interface HourlyTvl {
  t: number
  swap: number
  lend: number
  vault: number
  /** Zero where perps is not counted; null while it has no figure. */
  perps: number | null
}

/** Change over 24 hours between two hourly readings built the same way. */
export interface TvlChange {
  usd: number
  pct: number | null
  swapPct: number | null
  lendPct: number | null
  vaultPct: number | null
  perpsPct: number | null
}

/** Locked value by product for each day of an axis. The last day is still
 * open, so its reading is the present one. */
export interface TvlReadings {
  swap: number[]
  lend: number[]
  vault: number[]
  /** Null where perps is not counted. */
  perps: number[] | null
  /** Null without an hourly reading 24 hours back, or while either reading
   * lacks the perps figure it should count. */
  change24h: TvlChange | null
}

export function protocolTvl(a: AnalyticsData, axis: string[], countsPerps: boolean): TvlReadings {
  const withPerps = countsPerps && servesPerps(a)
  const [swap, lend, vault] = TVL_COLUMNS.map((column) => levelByDay(a.tvlDaily, column, axis))
  const perps = withPerps ? levelByDay(a.tvlDaily, PERPS_COLUMN, axis) : null
  return { swap, lend, vault, perps, change24h: tvlChange(hourlyTvl(a, withPerps)) }
}

/** The chart's components at each hour of the hourly window, each held
 * forward over a missing reading. Perps is not: a total that held it while
 * supplies leave lending would show money leaving. */
export function hourlyTvl(a: AnalyticsData, withPerps = false): HourlyTvl[] {
  const held = [0, 0, 0]
  return a.tvlHourly.map((row) => {
    TVL_COLUMNS.forEach((column, i) => {
      const v = row[column]
      if (v != null) held[i] = Number(v)
    })
    const perps = withPerps ? numOrNull(row[PERPS_COLUMN]) : 0
    return { t: Date.parse(row.t), swap: held[0], lend: held[1], vault: held[2], perps }
  })
}

const total = (r: HourlyTvl): number | null => (r.perps === null ? null : r.swap + r.lend + r.vault + r.perps)

export function tvlChange(readings: HourlyTvl[]): TvlChange | null {
  const pair = dayApart(readings)
  if (!pair) return null
  const { then, now } = pair
  const [before, after] = [total(then), total(now)]
  if (before === null || after === null) return null
  return {
    usd: after - before,
    pct: pctChange(before, after),
    swapPct: pctChange(then.swap, now.swap),
    lendPct: pctChange(then.lend, now.lend),
    vaultPct: pctChange(then.vault, now.vault),
    perpsPct: pctChange(then.perps ?? 0, now.perps ?? 0),
  }
}
