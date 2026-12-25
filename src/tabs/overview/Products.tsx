import type { Snapshot, TvlComponentId } from '../../data/snapshot'
import DataTable, { Stacked, type Column } from '../../components/DataTable'
import Panel from '../../components/Panel'
import SourceLine from '../../components/SourceLine'
import { definitions, tvlCountsPerps } from '../../lib/definitions'
import { fmtNum, fmtUsd, usdColumn } from '../../lib/format'
import { analyticsLinks, perpsLinks } from '../../lib/links'
import { usePageHref } from '../../lib/range'
import type { PageId } from '../../lib/route'
import { productColors } from '../../theme'

interface ProductRow {
  name: string
  color: string
  page: PageId
  anchor?: string
  locked: string
  lockedNote: string
  activity: string
  activityNote: string
  earned: string
  earnedNote: string
}

function productRows({ overview, lend, vaults, perps }: Snapshot): ProductRow[] {
  const locked = (id: TvlComponentId) => overview.tvl_components.find((c) => c.id === id)?.usd ?? 0
  const perpsInTvl = tvlCountsPerps(overview)
  const vaultNet = vaults.reduce((total, v) => total + v.deposits_24h_usd - v.redemptions_24h_usd, 0)
  const credited = overview.lender_interest_method === 'credited'
  const lockedUsd = usdColumn([
    ...overview.tvl_components.map((c) => c.usd),
    perps?.on_chain?.total_balance_usd ?? perps?.maker_equity_usd,
  ])
  const activityUsd = usdColumn([
    lend.net_deposits_24h_usd,
    lend.net_borrowed_24h_usd,
    vaultNet,
    overview.pool_volume_24h_usd,
    overview.propamm_volume_24h_usd,
    perps?.volume_24h_usd,
  ])
  const earnedUsd = usdColumn([
    overview.lender_interest_7d_usd,
    overview.swap_fees_24h_usd,
    perps?.fees_collected_usd,
  ])
  return [
    {
      name: 'Arch Lend',
      color: productColors.lend,
      page: 'markets',
      anchor: 'lend',
      locked: lockedUsd(locked('lend')),
      lockedNote: 'unborrowed liquidity',
      activity: activityUsd(lend.net_deposits_24h_usd, true),
      activityNote: `net deposits · ${activityUsd(lend.net_borrowed_24h_usd, true)} borrowed`,
      earned: earnedUsd(overview.lender_interest_7d_usd),
      earnedNote: credited ? 'lender interest, 7d' : 'lender interest, 7d est.',
    },
    {
      name: 'Vaults',
      color: productColors.vaults,
      page: 'markets',
      anchor: 'vaults',
      locked: lockedUsd(locked('vault')),
      lockedNote: 'recorded vault assets',
      activity: activityUsd(vaultNet, true),
      activityNote: 'net deposits',
      earned: '—',
      earnedNote: 'not served',
    },
    {
      name: 'Arch Swap Pools',
      color: productColors.swap,
      page: 'markets',
      anchor: 'pools',
      locked: lockedUsd(locked('swap')),
      lockedNote: 'pool reserves',
      activity: activityUsd(overview.pool_volume_24h_usd),
      activityNote: `${fmtNum(overview.pool_swaps_24h)} swaps`,
      earned: earnedUsd(overview.swap_fees_24h_usd),
      earnedNote: 'swap fees, 24h',
    },
    ...(overview.propamm_volume_24h_usd !== null
      ? [
          {
            name: 'PropAMM Maker',
            color: productColors.neutral,
            page: 'markets' as const,
            anchor: 'pools',
            locked: 'Not counted',
            lockedNote: 'maker inventory',
            activity: activityUsd(overview.propamm_volume_24h_usd),
            activityNote: '24h fills',
            earned: '—',
            earnedNote: 'no pool fee',
          },
        ]
      : []),
    ...(perps
      ? [
          {
            name: 'Arch Perps',
            color: productColors.perps,
            page: 'perps' as const,
            locked: perpsInTvl
              ? lockedUsd(locked('perps'))
              : perps.on_chain
                ? lockedUsd(perps.on_chain.total_balance_usd)
                : 'Not counted',
            lockedNote: perpsInTvl
              ? 'collateral, cash and coins'
              : perps.on_chain
                ? 'vault collateral (ex-TVL)'
                : `maker ${fmtUsd(perps.maker_equity_usd)}`,
            activity: perps.volume_24h_usd !== null ? activityUsd(perps.volume_24h_usd) : '—',
            activityNote: `24h vol · ${fmtUsd(perps.gross_open_interest_usd)} OI`,
            earned: earnedUsd(perps.fees_collected_usd),
            earnedNote: `taker fees · ${fmtUsd(perps.insurance_fund_usd)} ins.`,
          },
        ]
      : []),
  ]
}

/** One row per product: what it holds, what moved in the last 24 hours, what it earned. */
export default function Products({ data, compact = false }: { data: Snapshot; compact?: boolean }) {
  const href = usePageHref()
  const api = analyticsLinks(data.meta)
  const perpsApi = perpsLinks(data.meta)
  const columns: Column<ProductRow>[] = [
    {
      key: 'name',
      header: 'Product',
      cell: (r) => (
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-[2px]"
            style={{ background: r.color }}
          />
          <a className="link whitespace-nowrap" href={href(r.page, r.anchor)}>
            {r.name}
          </a>
        </span>
      ),
    },
    {
      key: 'locked',
      header: 'Held / TVL',
      primary: true,
      cell: (r) => <Stacked top={r.locked} sub={r.lockedNote} />,
    },
    {
      key: 'activity',
      header: 'Last 24h',
      primary: true,
      cell: (r) => <Stacked top={r.activity} sub={r.activityNote} />,
    },
    {
      key: 'earned',
      header: 'Earned',
      primary: true,
      cell: (r) => <Stacked top={r.earned} sub={r.earnedNote} />,
    },
  ]
  return (
    <Panel
      id="products"
      title="Products & Venues"
      subtitle="What each product holds, 24-hour flow or volume, and earnings across Arch Prime."
      definition={definitions.netFlows}
      actions={
        data.perps ? (
          <a className="btn" href={href('perps')}>
            Perps detail
          </a>
        ) : undefined
      }
      source={
        <SourceLine
          from={data.perps ? 'Arch Prime Analytics · Arch Perps Engine' : 'Arch Prime Analytics'}
          links={[
            { label: 'Markets (API)', href: api.markets },
            { label: 'Vaults (API)', href: api.vaults },
            { label: 'Pools (API)', href: api.pools },
            ...(data.perps && perpsApi ? [{ label: 'Perps (API)', href: perpsApi.markets }] : []),
          ]}
        />
      }
    >
      <DataTable
        columns={columns}
        rows={productRows(data)}
        rowKey={(r) => r.name}
        tableFrom={compact ? 'sm' : 'md'}
      />
    </Panel>
  )
}
