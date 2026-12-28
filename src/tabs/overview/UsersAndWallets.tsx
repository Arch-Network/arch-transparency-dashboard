import { useState } from 'react'
import { Bar, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from 'recharts'
import type { Snapshot } from '../../data/snapshot'
import ChartBox from '../../components/ChartBox'
import HeadlineMetric, { Delta } from '../../components/HeadlineMetric'
import Panel from '../../components/Panel'
import RangeToggle, { RANGES, sliceRange, type Range } from '../../components/RangeToggle'
import SourceLine from '../../components/SourceLine'
import { Badge } from '../../components/ui'
import { axisProps, chartMargin, dayAxis, gridProps, tooltipProps } from '../../lib/chart'
import { definitions, liveDefinitions } from '../../lib/definitions'
import { fmtDateShort, fmtNum, fmtPct } from '../../lib/format'
import { analyticsLinks } from '../../lib/links'
import { theyaDefinitions } from '../../lib/theyaDefinitions'
import { productColors } from '../../theme'

interface FundedRow {
  key: string
  label: string
  count: number
  color: string
  note?: string
}

/**
 * Users & Funded Wallets — protocol-wide active users (DAU/WAU/MAU), cumulative
 * growth, funded wallets ("wallets with money in them") by product, and aggregate
 * Theya user & funded-vault counts when published.
 */
export default function UsersAndWallets({ data }: { data: Snapshot }) {
  const { users, theya, tokens, meta } = data
  const [range, setRange] = useState<Range>('30D')

  const live = liveDefinitions(data)
  const theyaStats = theya?.user_stats ?? null
  if (!users && !theyaStats) return null

  const isFallback = users?.method === 'programs_fallback'
  const dailyRows = users ? sliceRange(users.daily, range) : []
  const today = users?.daily[users.daily.length - 1]?.date
  const links = analyticsLinks(meta)

  const fundedRows: FundedRow[] = []
  if (users?.funded_by_product) {
    const f = users.funded_by_product
    fundedRows.push(
      { key: 'lend-sup', label: 'Arch Lend Suppliers', count: f.lend_suppliers, color: productColors.lend },
      { key: 'lend-bor', label: 'Arch Lend Borrowers', count: f.lend_borrowers, color: productColors.lend, note: 'subset of suppliers' },
      { key: 'vaults', label: 'Arch Vaults Holders', count: f.vault_holders, color: productColors.vaults },
      { key: 'clamm', label: 'Arch Swap Active LPs', count: f.clamm_lps, color: productColors.swap },
      { key: 'perps', label: 'Arch Perps Accounts', count: f.perps_accounts, color: productColors.perps },
    )
  }
  if (theyaStats) {
    fundedRows.push({
      key: 'theya',
      label: 'Theya Funded Vaults',
      count: theyaStats.funded_vaults,
      color: productColors.custody,
      note: `${fmtNum(theyaStats.funded_users)} users`,
    })
  }
  const maxFunded = Math.max(1, ...fundedRows.map((r) => r.count))

  const csvConfig =
    users && users.daily.length > 0
      ? {
          filename: 'arch-prime-users-daily.csv',
          rows: () =>
            users.daily.map((d) => ({
              date: d.date,
              daily_active_users: d.active,
              new_users: d.new_users,
              cumulative_users: d.cumulative,
            })),
        }
      : users && users.by_product.length > 0
        ? {
            filename: 'arch-prime-users-by-product.csv',
            rows: () =>
              users.by_product.map((p) => ({
                product: p.label,
                dau_24h: p.dau,
                wau_7d: p.wau,
                mau_30d: p.mau,
                total_users: p.total_users,
              })),
          }
        : undefined

  return (
    <Panel
      id="users"
      title="Users & Funded Wallets"
      subtitle={
        isFallback
          ? 'Decoded per-program user activity across Arch Prime (cross-program deduplication activates when /v1/protocol/users is deployed).'
          : 'Deduplicated wallets active on Arch Prime, wallets currently holding funds, and Theya custody users.' +
            (users && users.perps_trades_through === null ? ' Wallets that only traded perps that day are not counted yet, so these read low.' : '')
      }
      definition={live.protocolUsers}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {isFallback && <Badge tone="warn">Per-program sum</Badge>}
          {users && users.daily.length > 0 && <RangeToggle value={range} onChange={setRange} options={RANGES} />}
        </div>
      }
      source={
        <SourceLine
          from={theyaStats ? 'Arch Prime Analytics & Theya roster' : 'Arch Prime Analytics'}
          links={[
            ...(users
              ? [
                  {
                    label: isFallback ? 'Programs (API)' : 'Protocol users (API)',
                    href: isFallback ? links.programs : links.protocolUsers,
                  },
                ]
              : []),
            ...(theyaStats && theya ? [{ label: 'Prime transparency (API)', href: theya.source_url }] : []),
          ]}
          csv={csvConfig}
        />
      }
    >
      {/* Top 4-figure summary strip */}
      <div className="grid grid-cols-2 gap-x-5 gap-y-4 lg:grid-cols-4">
        {users && (
          <HeadlineMetric
            size="figure"
            label={isFallback ? 'Program Users (all-time)' : 'Total Users'}
            value={fmtNum(users.summary.total_users)}
            definition={live.protocolUsers}
            note={
              users.summary.new_users_7d !== null && users.summary.new_users_30d !== null
                ? `+${fmtNum(users.summary.new_users_7d)} new 7d · +${fmtNum(users.summary.new_users_30d)} new 30d`
                : `${users.by_product.length} decoded programs`
            }
          />
        )}

        {users && (
          <HeadlineMetric
            size="figure"
            label="Active Users (DAU)"
            value={fmtNum(users.summary.dau)}
            comparison={
              users.summary.dau_change_pct !== null ? (
                <Delta pct={users.summary.dau_change_pct} suffix="vs prior 24h" />
              ) : undefined
            }
            note={`WAU ${fmtNum(users.summary.wau)} · MAU ${fmtNum(users.summary.mau)}`}
          />
        )}

        <HeadlineMetric
          size="figure"
          label="Funded Wallets"
          value={users?.summary.funded_wallets !== null && users ? fmtNum(users.summary.funded_wallets) : '—'}
          definition={definitions.fundedWallets}
          note={
            users?.summary.funded_share_pct !== null && users
              ? `${fmtPct(users.summary.funded_share_pct, 1)} of all-time users holding funds now`
              : isFallback
                ? 'Available once /v1/protocol/users is deployed'
                : 'Positive balance across Lend, Vaults, Swap, Perps'
          }
        />

        {theyaStats ? (
          <HeadlineMetric
            size="figure"
            label="Theya Funded Vaults"
            value={fmtNum(theyaStats.funded_vaults)}
            definition={theyaDefinitions.theyaUsers}
            note={`${fmtNum(theyaStats.funded_users)} funded / ${fmtNum(theyaStats.total_users)} users · ${fmtNum(theyaStats.active_users_24h)} DAU`}
          />
        ) : tokens ? (
          <HeadlineMetric
            size="figure"
            label="Token Holders"
            value={fmtNum(tokens.ausd_holders)}
            note={`aUSD holders · ${fmtNum(tokens.abtc_holders)} aBTC holders`}
          />
        ) : (
          <HeadlineMetric
            size="figure"
            label="New Users (24h)"
            value={users?.summary.new_users_24h !== null && users ? fmtNum(users.summary.new_users_24h) : '—'}
            note={
              users?.summary.returning_users_24h !== null && users
                ? `${fmtNum(users.summary.returning_users_24h)} returning in last 24h`
                : undefined
            }
          />
        )}
      </div>

      {/* Main grid: Daily Active & New Users chart + Funded Wallets & Product breakdown */}
      <div
        className={`mt-5 grid grid-cols-1 gap-5 border-t border-line pt-5 ${
          dailyRows.length > 0 ? 'lg:grid-cols-12' : 'lg:grid-cols-2'
        }`}
      >
        {dailyRows.length > 0 && (
          <div className="lg:col-span-7">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span className="font-medium text-ink">Daily Active & New Users</span>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-2">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-[2px]" style={{ background: productColors.lend }} />
                  Active (DAU)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-[2px]" style={{ background: productColors.vaults }} />
                  New wallets
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-[2px] w-3 rounded-pill" style={{ background: productColors.emerald }} />
                  Cumulative
                </span>
              </div>
            </div>
            <ChartBox size="regular">
              <ComposedChart data={dailyRows} margin={{ ...chartMargin, right: 8 }}>
                <CartesianGrid {...gridProps} />
                <XAxis {...dayAxis(dailyRows, 'Today')} />
                <YAxis
                  yAxisId="left"
                  {...axisProps}
                  allowDecimals={false}
                  tickFormatter={(v) => fmtNum(v)}
                  width={42}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  {...axisProps}
                  allowDecimals={false}
                  tickFormatter={(v) => fmtNum(v)}
                  width={46}
                />
                <Tooltip
                  {...tooltipProps}
                  formatter={(v: number, name: string) => [fmtNum(v), name]}
                  labelFormatter={(d: string) => (d === today ? `${fmtDateShort(d)} · today so far` : fmtDateShort(d))}
                />
                <Bar
                  yAxisId="left"
                  dataKey="active"
                  name="Active users"
                  fill={productColors.lend}
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  yAxisId="left"
                  dataKey="new_users"
                  name="New users"
                  fill={productColors.vaults}
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="cumulative"
                  name="Cumulative users"
                  stroke={productColors.emerald}
                  strokeWidth={1.75}
                  dot={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ChartBox>
          </div>
        )}

        <div className={dailyRows.length > 0 ? 'space-y-5 lg:col-span-5' : 'space-y-5 lg:col-span-2 lg:grid lg:grid-cols-2 lg:gap-6 lg:space-y-0'}>
          {fundedRows.length > 0 && (
            <div>
              <div className="mb-2.5 flex items-baseline justify-between gap-2 text-[12px]">
                <span className="font-medium text-ink">Wallets With Funds by Product</span>
                <span className="text-[11px] text-ink-3">Active positions now</span>
              </div>
              <div className="space-y-2.5">
                {fundedRows.map((row) => {
                  const widthPct = row.count > 0 ? Math.max(3, (row.count / maxFunded) * 100) : 0
                  return (
                    <div key={row.key}>
                      <div className="mb-1 flex items-baseline justify-between gap-2 text-[12px]">
                        <span className="flex min-w-0 items-center gap-1.5 text-ink-2">
                          <span className="size-2 shrink-0 rounded-[2px]" style={{ background: row.color }} />
                          <span className="truncate">{row.label}</span>
                          {row.note && <span className="hidden text-[11px] text-ink-3 sm:inline">({row.note})</span>}
                        </span>
                        <span className="num shrink-0 font-semibold text-ink">{fmtNum(row.count)}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-pill bg-soft-2">
                        <div className="h-full rounded-pill" style={{ width: `${widthPct}%`, background: row.color }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {users && users.by_product.length > 0 && (
            <div>
              <div className="mb-2 flex items-baseline justify-between gap-2 text-[12px]">
                <span className="font-medium text-ink">Active Users by Product</span>
                <span className="text-[11px] text-ink-3">Unique wallets per product</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[12px]">
                  <thead>
                    <tr className="border-b border-line text-left text-[11px] font-medium text-ink-3">
                      <th className="py-1.5 pr-2 font-medium">Product</th>
                      <th className="py-1.5 px-2 text-right font-medium">DAU</th>
                      <th className="py-1.5 px-2 text-right font-medium">WAU</th>
                      <th className="py-1.5 px-2 text-right font-medium">MAU</th>
                      <th className="py-1.5 pl-2 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {users.by_product.map((p) => (
                      <tr key={p.id}>
                        <td className="py-1.5 pr-2 font-medium text-ink">{p.label}</td>
                        <td className="num py-1.5 px-2 text-right text-ink">{fmtNum(p.dau)}</td>
                        <td className="num py-1.5 px-2 text-right text-ink-2">{fmtNum(p.wau)}</td>
                        <td className="num py-1.5 px-2 text-right text-ink-2">{fmtNum(p.mau)}</td>
                        <td className="num py-1.5 pl-2 text-right font-semibold text-ink">{fmtNum(p.total_users)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </Panel>
  )
}
