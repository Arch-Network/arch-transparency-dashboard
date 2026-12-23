import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts'
import type { PerpsSnapshot } from '../../data/perps'
import type { SnapshotMeta } from '../../data/snapshot'
import ChartBox from '../../components/ChartBox'
import Panel from '../../components/Panel'
import RangeToggle, { RANGES, sliceRange, type Range } from '../../components/RangeToggle'
import SourceLine from '../../components/SourceLine'
import { axisProps, chartMargin, dayAxis, gridProps, tooltipProps } from '../../lib/chart'
import { fmtDateShort, fmtNum } from '../../lib/format'
import { perpsTradersLink } from '../../lib/links'
import { perpsDefinitions } from '../../lib/perpsDefinitions'
import { productColors } from '../../theme'

/** Wallets that traded perps each UTC day, today's bar the day so far. */
export default function DailyTraders({ perps, meta }: { perps: PerpsSnapshot; meta: SnapshotMeta }) {
  const [range, setRange] = useState<Range>('30D')
  const traders = perps.traders
  if (!traders || traders.daily.length === 0) return null

  const days = traders.daily
  const today = perps.read_at.slice(0, 10)
  const openDay = days[days.length - 1].date === today ? today : undefined
  const rows = sliceRange(days, range)
  const best = days
    .filter((d) => d.date !== openDay)
    .reduce<(typeof days)[number] | null>((top, d) => (!top || d.wallets > top.wallets ? d : top), null)
  const link = perpsTradersLink(meta)

  return (
    <Panel
      id="perps-daily-traders"
      title="Daily active wallets"
      subtitle={
        <>
          {best && (
            <>
              Best day <span className="num font-medium text-ink">{fmtNum(best.wallets)}</span> on {fmtDateShort(best.date)}
              {' · '}
            </>
          )}
          <span className="num font-medium text-ink">{fmtNum(traders.total)}</span> different wallets since{' '}
          {fmtDateShort(days[0].date)}
        </>
      }
      definition={perpsDefinitions.dailyTraders}
      actions={<RangeToggle value={range} onChange={setRange} options={RANGES} />}
      source={
        <SourceLine
          from="Arch Perps Engine fills, counted by Arch Prime rewards"
          links={link ? [{ label: 'Perps wallets by day (API)', href: link }] : []}
          csv={{
            filename: 'arch-perps-wallets-daily.csv',
            rows: () => days.map((d) => ({ date: d.date, active_wallets: d.wallets })),
          }}
        />
      }
    >
      <ChartBox>
        <BarChart data={rows} margin={chartMargin}>
          <CartesianGrid {...gridProps} />
          <XAxis {...dayAxis(rows, openDay && 'Today')} />
          <YAxis {...axisProps} allowDecimals={false} tickFormatter={(v: number) => fmtNum(v)} width={52} />
          <Tooltip
            {...tooltipProps}
            formatter={(v: number) => fmtNum(v)}
            labelFormatter={(d: string) => (d === openDay ? `${fmtDateShort(d)} · today so far` : fmtDateShort(d))}
          />
          <Bar
            dataKey="wallets"
            name="Active wallets"
            fill={productColors.perps}
            radius={[3, 3, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ChartBox>
    </Panel>
  )
}
