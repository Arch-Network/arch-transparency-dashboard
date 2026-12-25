import type { AnalyticsData, ChartRow } from './analytics.js'
import { dayApart, levelByDay, num, pctChange } from './series.js'

// Locked value as analytics' protocol chart serves it: components that add to
// the total with no asset counted twice, each bucket its closing state.

/** The components always counted (analytics' `tvl` metric). */
export const TVL_COLUMNS = ['swap_liquidity_usd', 'lend_available_usd', 'vault_assets_usd'] as const

/** The cash and coins in perps accounts, counted under `tvlCountsPerps`. An
 * older analytics build does not serve it. Null while something held there has
 * no price. */
const PERPS_COLUMN = 'perps_collateral_usd'

export const hasPerps = (row: ChartRow | undefined): boolean => row?.[PERPS_COLUMN] != null

/** Locked value by product at one hour. */
export interface HourlyTvl {
  t: number
  swap: number
  lend: number
  vault: number
  /** Zero where perps is not counted. */
  perps: number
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
  /** Null without an hourly reading 24 hours back. */
  change24h: TvlChange | null
}

/** With perps counted, a bucket it has no figure for is passed over whole, the
 * other components with it: holding perps alone while supplies leave lending
 * would show money leaving. A day passed over keeps its last whole hour. */
export function protocolTvl(a: AnalyticsData, axis: string[], countsPerps: boolean): TvlReadings {
  // Days before the first figure are whole: perps accounts held nothing yet.
  const first = countsPerps ? a.tvlDaily.findIndex(hasPerps) : -1
  const withPerps = first >= 0
  const hourly = withPerps ? a.tvlHourly.filter(hasPerps) : a.tvlHourly
  const daily = withPerps ? [...hourly, ...a.tvlDaily.filter((row, i) => i < first || hasPerps(row))] : a.tvlDaily
  const [swap, lend, vault] = TVL_COLUMNS.map((column) => levelByDay(daily, column, axis))
  const perps = withPerps ? levelByDay(daily, PERPS_COLUMN, axis) : null
  return { swap, lend, vault, perps, change24h: tvlChange(hourlyTvl(hourly, withPerps)) }
}

/** The chart's components at each hour of the hourly window, each held
 * forward over a missing reading. */
export function hourlyTvl(rows: ChartRow[], withPerps = false): HourlyTvl[] {
  const held = [0, 0, 0]
  return rows.map((row) => {
    TVL_COLUMNS.forEach((column, i) => {
      const v = row[column]
      if (v != null) held[i] = Number(v)
    })
    const perps = withPerps ? num(row[PERPS_COLUMN]) : 0
    return { t: Date.parse(row.t), swap: held[0], lend: held[1], vault: held[2], perps }
  })
}

const total = (r: HourlyTvl): number => r.swap + r.lend + r.vault + r.perps

export function tvlChange(readings: HourlyTvl[]): TvlChange | null {
  const pair = dayApart(readings)
  if (!pair) return null
  const { then, now } = pair
  return {
    usd: total(now) - total(then),
    pct: pctChange(total(then), total(now)),
    swapPct: pctChange(then.swap, now.swap),
    lendPct: pctChange(then.lend, now.lend),
    vaultPct: pctChange(then.vault, now.vault),
    perpsPct: pctChange(then.perps, now.perps),
  }
}
