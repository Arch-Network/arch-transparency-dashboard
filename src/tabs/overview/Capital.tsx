import { useState } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Snapshot, TvlComponentId, TvlDaily } from '../../data/snapshot'
import ChartBox from '../../components/ChartBox'
import Panel from '../../components/Panel'
import RangeToggle, { RANGES, sliceRange, type Range } from '../../components/RangeToggle'
import Segmented from '../../components/Segmented'
import SourceLine from '../../components/SourceLine'
import { axisProps, chartMargin, dayAxis, gridProps, legendProps, lineProps, tooltipProps } from '../../lib/chart'
import { liveDefinitions } from '../../lib/definitions'
import { fmtDateShort, fmtUsd } from '../../lib/format'
import { analyticsLinks, perpsLinks } from '../../lib/links'
import { tvlParts } from '../../lib/tvl'
import { tradingVolume, venueDays, type Venue } from '../../lib/volume'
import { colors, productColors } from '../../theme'

const PARTS: Record<TvlComponentId, { label: string; dataKey: keyof TvlDaily; color: string }> = {
  lend: { label: 'Lend liquidity', dataKey: 'lend_usd', color: productColors.lend },
  vault: { label: 'Vault assets', dataKey: 'vault_usd', color: productColors.vaults },
  swap: { label: 'Swap liquidity', dataKey: 'swap_usd', color: productColors.swap },
  perps: { label: 'Perps collateral', dataKey: 'perps_usd', color: productColors.perps },
}

/** Row 1 of Overview's 2-column visual chart grid: TVL Over Time | Daily Volume (with cumulative overlay). */
export default function Capital({ data }: { data: Snapshot }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <TvlChart data={data} />
      <VolumeChart data={data} />
    </div>
  )
}

function TvlChart({ data }: { data: Snapshot }) {
  const { overview, series, meta } = data
  const [range, setRange] = useState<Range>('30D')
  const definition = liveDefinitions(data).tvl
  const rows = sliceRange(series.tvl_daily, range)
  const today = series.tvl_daily[series.tvl_daily.length - 1]?.date
  const leftOutUsd = overview.tvl_left_out.reduce((total, m) => total + (m.available_usd ?? 0), 0)

  return (
    <Panel
      id="tvl"
      title="TVL Over Time"
      subtitle={
        'Stacked by product.' +
        (overview.tvl_left_out.length > 0 ? ` Excludes ${fmtUsd(leftOutUsd)} unpriced.` : '')
      }
      definition={definition}
      actions={<RangeToggle value={range} onChange={setRange} options={RANGES} />}
      source={
        <SourceLine
          from="Arch Prime Analytics"
          links={[{ label: 'Daily TVL (API)', href: analyticsLinks(meta).protocolDaily('tvl') }]}
          csv={{
            filename: 'arch-prime-tvl-daily.csv',
            rows: () =>
              series.tvl_daily.map((r) => ({
                date: r.date,
                lend_usd: r.lend_usd,
                vault_usd: r.vault_usd,
                swap_usd: r.swap_usd,
                perps_usd: r.perps_usd,
                total_usd: r.lend_usd + r.vault_usd + r.swap_usd + (r.perps_usd ?? 0),
              })),
          }}
        />
      }
    >
      <ChartBox>
        <AreaChart data={rows} margin={chartMargin}>
          <CartesianGrid {...gridProps} />
          <XAxis {...dayAxis(rows, 'Now')} />
          <YAxis {...axisProps} tickFormatter={(v) => fmtUsd(v)} width={56} />
          <Tooltip
            {...tooltipProps}
            formatter={(v: number) => fmtUsd(v)}
            labelFormatter={(d: string) => (d === today ? `${fmtDateShort(d)} · now` : fmtDateShort(d))}
          />
          <Legend {...legendProps} />
          {tvlParts(overview).map(({ id }) => (
            <Area
              key={id}
              type="monotone"
              dataKey={PARTS[id].dataKey}
              name={PARTS[id].label}
              stackId="tvl"
              stroke={PARTS[id].color}
              strokeWidth={1.6}
              fill={PARTS[id].color}
              fillOpacity={0.88}
              isAnimationActive={false}
            />
          ))}
        </AreaChart>
      </ChartBox>
    </Panel>
  )
}

const VENUES: { id: Venue; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'perps', label: 'Perps' },
  { id: 'spot', label: 'Spot' },
]

function VolumeChart({ data }: { data: Snapshot }) {
  const { overview, meta } = data
  const [range, setRange] = useState<Range>('30D')
  const [chosen, setVenue] = useState<Venue>('all')
  const volume = tradingVolume(data)
  const withPerps = volume.perps_cum_usd !== null
  const withPropAmm = overview.propamm_volume_cum_usd !== null
  const venue = withPerps ? chosen : 'spot'
  const rows = sliceRange(venueDays(volume.days, venue), range)
  const today = meta.as_of.slice(0, 10)
  const openDay = volume.days[volume.days.length - 1]?.date === today ? today : undefined
  const perpsApi = perpsLinks(meta)
  const bars = [
    ...(venue !== 'spot' ? [{ key: 'perps_usd', name: 'Perps', color: productColors.perps }] : []),
    ...(venue !== 'perps' && withPropAmm
      ? [{ key: 'propamm_usd', name: 'PropAMM fills', color: productColors.propamm }]
      : []),
    ...(venue !== 'perps' ? [{ key: 'pool_usd', name: 'Pool swaps', color: productColors.swap }] : []),
  ]

  return (
    <Panel
      id="volume"
      title={withPerps ? 'Daily Volume' : 'Daily Spot Volume'}
      subtitle={
        (venue === 'perps'
          ? 'Perps notional, with a running total.'
          : `${venue === 'all' ? 'Perps notional, p' : 'P'}ool swaps${withPropAmm ? ' and PropAMM fills' : ''}, with a running total.${withPerps ? '' : ' Perps volume is not included.'}`) +
        (venue !== 'spot' && !volume.perps_whole ? ' Some perps days are not counted.' : '')
      }
      definition={liveDefinitions(data).volume}
      actions={
        <>
          {withPerps && <Segmented label="Venue" options={VENUES} value={venue} onChange={setVenue} />}
          <RangeToggle value={range} onChange={setRange} options={RANGES} />
        </>
      }
      source={
        <SourceLine
          from={withPerps ? 'Arch Prime Analytics · Arch Perps Engine' : 'Arch Prime Analytics'}
          links={[
            { label: 'Daily spot volume (API)', href: analyticsLinks(meta).protocolDaily('volume') },
            ...(withPerps && perpsApi ? [{ label: 'Perps markets (API)', href: perpsApi.markets }] : []),
          ]}
          csv={{
            filename: 'arch-prime-volume-daily.csv',
            rows: () =>
              venueDays(volume.days, withPerps ? 'all' : 'spot').map(({ perps_usd, ...d }) => ({
                ...d,
                perps_usd: withPerps ? perps_usd : null,
              })),
          }}
        />
      }
    >
      <ChartBox>
        <ComposedChart data={rows} margin={chartMargin}>
          <CartesianGrid {...gridProps} />
          <XAxis {...dayAxis(rows, openDay && 'Today')} />
          <YAxis yAxisId="d" {...axisProps} tickFormatter={(v) => fmtUsd(v)} width={52} />
          <YAxis yAxisId="c" orientation="right" {...axisProps} tickFormatter={(v) => fmtUsd(v)} width={52} />
          <Tooltip
            {...tooltipProps}
            formatter={(v: number) => fmtUsd(v)}
            labelFormatter={(d: string) => (d === openDay ? `${fmtDateShort(d)} · today so far` : fmtDateShort(d))}
          />
          <Legend {...legendProps} />
          {bars.map((b, i) => (
            <Bar
              key={b.key}
              yAxisId="d"
              dataKey={b.key}
              name={b.name}
              stackId="v"
              fill={b.color}
              radius={i === bars.length - 1 ? [3, 3, 0, 0] : [0, 0, 0, 0]}
              isAnimationActive={false}
            />
          ))}
          <Line yAxisId="c" dataKey="cumulative_usd" name="Cumulative" stroke={colors.ink} {...lineProps} />
        </ComposedChart>
      </ChartBox>
    </Panel>
  )
}
