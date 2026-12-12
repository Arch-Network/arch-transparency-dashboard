import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts'
import type { PerpsDailyVolume, PerpsSnapshot } from '../../data/perps'
import type { SnapshotMeta } from '../../data/snapshot'
import ChartBox from '../../components/ChartBox'
import Panel from '../../components/Panel'
import RangeToggle, { RANGES, sliceRange, type Range } from '../../components/RangeToggle'
import SourceLine from '../../components/SourceLine'
import { axisProps, chartMargin, dayAxis, gridProps, tooltipProps } from '../../lib/chart'
import { fmtDateShort, fmtUsd } from '../../lib/format'
import { perpsLinks } from '../../lib/links'
import { perpsDefinitions } from '../../lib/perpsDefinitions'
import { productColors } from '../../theme'

/** Volume traded across every perps market each UTC day, today's bar the day so far. */
export default function DailyVolume({ perps, meta }: { perps: PerpsSnapshot; meta: SnapshotMeta }) {
  const [range, setRange] = useState<Range>('30D')
  const days = perps.volume_daily
  if (!days || days.length === 0) return null

  const today = perps.read_at.slice(0, 10)
  const openDay = days[days.length - 1].date === today ? today : undefined
  const rows = sliceRange(days, range)
  const counted = days.filter((d): d is PerpsDailyVolume & { volume_usd: number } => d.volume_usd !== null)
  const closed = counted.filter((d) => d.date !== openDay)
  const best = closed.reduce<(typeof closed)[number] | null>((top, d) => (!top || d.volume_usd > top.volume_usd ? d : top), null)
  const total = counted.reduce((sum, d) => sum + d.volume_usd, 0)
  const whole = counted.length === days.length
  const busiest = perps.markets[0]
  const api = perpsLinks(meta)

  return (
    <Panel
      id="perps-daily-volume"
      title="Daily trading volume"
      subtitle={
        <>
          {best && (
            <>
              Best day <span className="num font-medium text-ink">{fmtUsd(best.volume_usd)}</span> on {fmtDateShort(best.date)}
              {' · '}
            </>
          )}
          {whole ? 'All-time' : 'Days counted'} <span className="num font-medium text-ink">{fmtUsd(total)}</span> since{' '}
          {fmtDateShort(days[0].date)}
        </>
      }
      definition={perpsDefinitions.dailyVolume}
      actions={<RangeToggle value={range} onChange={setRange} options={RANGES} />}
      source={
        <SourceLine
          from="Arch Perps Engine"
          links={
            api && busiest
              ? [{ label: `${busiest.symbol} daily candles (API)`, href: api.dailyCandles(busiest.id) }]
              : []
          }
          csv={{
            filename: 'arch-perps-volume-daily.csv',
            rows: () => days.map((d) => ({ date: d.date, volume_usd: d.volume_usd })),
          }}
        />
      }
    >
      <ChartBox>
        <BarChart data={rows} margin={chartMargin}>
          <CartesianGrid {...gridProps} />
          <XAxis {...dayAxis(rows, openDay && 'Today')} />
          <YAxis {...axisProps} tickFormatter={(v: number) => fmtUsd(v)} width={52} />
          <Tooltip
            {...tooltipProps}
            formatter={(v: number) => fmtUsd(v)}
            labelFormatter={(d: string) => (d === openDay ? `${fmtDateShort(d)} · today so far` : fmtDateShort(d))}
          />
          <Bar
            dataKey="volume_usd"
            name="Volume"
            fill={productColors.perps}
            radius={[3, 3, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ChartBox>
    </Panel>
  )
}
