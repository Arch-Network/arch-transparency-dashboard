import type { Snapshot } from '../../data/snapshot'
import HeadlineMetric, { Delta, Sparkline } from '../../components/HeadlineMetric'
import { MetricsBar, StatStrip, type MetricBarItem } from '../../components/ui'
import { definitions, liveDefinitions } from '../../lib/definitions'
import { fmtNum, fmtPct, fmtToken, fmtUsd } from '../../lib/format'
import { perpsDefinitions } from '../../lib/perpsDefinitions'
import { usePageHref } from '../../lib/range'
import { tradingVolume } from '../../lib/volume'

/**
 * Overview lead: four KPI cards (TVL, volume on every venue, perps open interest, trading fees),
 * then a strip of supporting figures. While the perps engine is unread the cards say they are spot
 * alone, and lender interest takes the open interest card's place.
 */
export default function Summary({ data }: { data: Snapshot }) {
  const { overview, series, lend, chain, tokens, perps, users } = data
  const live = liveDefinitions(data)
  const href = usePageHref()
  const book = lend.loan_book
  const volume = tradingVolume(data)
  const credited = overview.lender_interest_method === 'credited'
  const tvlTotals = series.tvl_daily.map((r) => r.swap_usd + r.lend_usd + r.vault_usd + (r.perps_usd ?? 0))
  const busiest = [...lend.markets].sort((a, b) => (b.borrowed_usd ?? 0) - (a.borrowed_usd ?? 0))[0]

  const stripItems: MetricBarItem[] = [
    ...(users
      ? [
          {
            label: users.method === 'protocol' ? 'Total Users' : 'Program Users',
            value: fmtNum(users.summary.total_users),
            sub: `${fmtNum(users.summary.dau)} DAU · ${fmtNum(users.summary.mau)} MAU`,
            definition: live.protocolUsers,
            href: href('overview', 'users'),
          },
          ...(users.summary.funded_wallets !== null
            ? [
                {
                  label: 'Funded Wallets',
                  value: fmtNum(users.summary.funded_wallets),
                  sub:
                    users.summary.funded_share_pct !== null
                      ? `${fmtPct(users.summary.funded_share_pct, 1)} of users`
                      : 'holding funds',
                  definition: definitions.fundedWallets,
                  href: href('overview', 'users'),
                },
              ]
            : []),
        ]
      : []),
    ...(perps
      ? [
          {
            label: 'Lender Interest',
            value: fmtUsd(overview.lender_interest_cum_usd),
            sub: `${fmtUsd(overview.lender_interest_7d_usd)} in 7d${credited ? '' : ', est.'}`,
            definition: live.lenderInterest,
          },
        ]
      : []),
    {
      label: 'Debt Outstanding',
      value: fmtUsd(lend.borrowed_usd),
      sub: `${fmtPct(lend.utilization_pct)} utilization`,
      definition: definitions.debt,
    },
    book
      ? {
          label: 'Accounts in Debt',
          value: fmtNum(book.accounts),
          sub: `${fmtNum(book.wallets)} wallets`,
          definition: live.borrowers,
        }
      : {
          label: 'Borrowing Accounts (all-time)',
          value: fmtNum(lend.borrowers),
          definition: live.borrowers,
        },
    ...(busiest
      ? [
          {
            label: `${busiest.symbol} Supply / Borrow APR`,
            value: `${fmtPct(busiest.supply_apr_pct, 2)} / ${fmtPct(busiest.borrow_apr_pct, 2)}`,
          },
        ]
      : []),
    ...(tokens ? [{ label: 'BTC on Arch', value: fmtToken(tokens.abtc_supply, 'aBTC') }] : []),
    ...(chain
      ? [
          { label: 'Transactions (24h)', value: fmtNum(chain.tx_24h) },
          ...(chain.avg_block_time_ms !== null
            ? [{ label: 'Avg Block Time', value: `${Math.round(chain.avg_block_time_ms)} ms`, definition: definitions.blockTime }]
            : []),
          { label: 'Validators', value: String(chain.validators_active) },
        ]
      : []),
  ]

  return (
    <div className="space-y-3.5">
      <StatStrip columns={4}>
        <HeadlineMetric
          label="Total Value Locked"
          value={fmtUsd(overview.tvl_usd)}
          definition={live.tvl}
          comparison={
            <span className="flex items-center gap-2.5">
              {overview.tvl_change_24h_pct !== null && <Delta pct={overview.tvl_change_24h_pct} suffix="24h" />}
              <Sparkline values={tvlTotals} />
            </span>
          }
        />
        <HeadlineMetric
          label={volume.perps_cum_usd !== null ? 'Trading Volume (all-time)' : 'Spot Volume (all-time)'}
          value={fmtUsd(volume.cum_usd)}
          definition={live.volume}
          note={
            <>
              <span className="block">
                {volume.last_24h_usd !== null
                  ? `${fmtUsd(volume.last_24h_usd)} in the last 24h`
                  : `${fmtUsd(overview.volume_24h_usd)} spot in the last 24h`}
              </span>
              <span className="block">
                {volume.perps_cum_usd !== null
                  ? `Perps ${fmtUsd(volume.perps_cum_usd)}${volume.perps_whole ? '' : ' (days counted)'} · Spot ${fmtUsd(volume.spot_cum_usd)}`
                  : 'Perps volume not included'}
              </span>
            </>
          }
        />
        {perps && (
          <HeadlineMetric
            label="Perps Open Interest"
            value={fmtUsd(perps.gross_open_interest_usd)}
            definition={perpsDefinitions.openInterest}
            note={
              <>
                <span className="block">
                  Long {fmtUsd(perps.long_open_interest_usd)} · Short {fmtUsd(perps.short_open_interest_usd)}
                </span>
                <a className="link" href={href('perps')}>
                  {fmtNum(perps.markets_with_oi)} of {fmtNum(perps.markets_total)} markets with positions
                </a>
              </>
            }
          />
        )}
        <HeadlineMetric
          label={perps ? 'Trading Fees (all-time)' : 'Swap Fees (all-time)'}
          value={fmtUsd(overview.swap_fees_cum_usd + (perps?.fees_collected_usd ?? 0))}
          definition={perps ? definitions.tradingFees : definitions.swapFees}
          note={
            perps
              ? `Perps ${fmtUsd(perps.fees_collected_usd)} · Swap pools ${fmtUsd(overview.swap_fees_cum_usd)}`
              : `${fmtUsd(overview.swap_fees_24h_usd)} in the last 24h · perps fees not included`
          }
        />
        {!perps && (
          <HeadlineMetric
            label="Interest Earned by Lenders"
            value={fmtUsd(overview.lender_interest_cum_usd)}
            definition={live.lenderInterest}
            note={`${fmtUsd(overview.lender_interest_7d_usd)} ${credited ? 'credited in the last 7 days' : 'in the last 7 days, estimated'}`}
          />
        )}
      </StatStrip>

      <MetricsBar items={stripItems} />
    </div>
  )
}
