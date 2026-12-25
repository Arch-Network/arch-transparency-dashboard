import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import type { AnalyticsData, ChartRow } from '../server/analytics.js'
import { archLadder, type ArchMakerQuotes } from '../server/archLadder.js'
import { assemble } from '../server/assemble.js'
import { decodeBridges } from '../server/bridge.js'
import { loadConfig, type Config } from '../server/config.js'
import type { GetJson } from '../server/http.js'
import { decodePerpsExchange } from '../server/perps.js'
import { DAY_MS, dailyVolumeReader } from '../server/perpsVolume.js'
import { parseTheya } from '../server/theya.js'
import type { Snapshot } from '../src/data/snapshot.js'
import { aboutAbtc, aboutAusd } from '../src/lib/aboutTokens.js'
import { definitionEntries, liveDefinitions } from '../src/lib/definitions.js'
import { afterWithdrawal } from '../src/lib/withdrawal.js'
import { ABTC_MINT, AUSD_MINT, bridgeAccounts } from './fixtures/bridgeAccounts.js'
import { olderAnalytics } from './fixtures/olderBuild.js'
import { makeExchangeAccount, PERPS_MINT, PERPS_PROGRAM, perpsFixture } from './fixtures/perpsFixture.js'
import { primeTransparencyFixture, theyaSourceUrl } from './fixtures/theya.js'
import { analytics, BTC_BANK, config, ETH_BANK, explorer, loanBook, NOW, SHARE_BANK, USD_BANK } from './fixtures/world.js'
import { importsInto } from './importGuard.js'

// Pins what `assemble` derives from a fixed pair of upstream payloads against
// figures worked out by hand from the fixture (`fixtures/world.ts`), for the
// current analytics build and for an older one. Run with `npm run check`.
// No network: the upstream responses are the fixture.

const near = (actual: number | null, expected: number, what: string) => {
  assert.ok(
    actual !== null && Math.abs(actual - expected) < 1e-6,
    `${what}: expected ${expected}, got ${actual}`,
  )
}

const marketOf = (s: Snapshot, address: string) => {
  const m = s.lend.markets.find((x) => x.address === address)
  assert.ok(m, `market ${address} is in the snapshot`)
  return m
}

const checks: [string, () => void | Promise<void>][] = []
const check = (name: string, run: () => void | Promise<void>) => checks.push([name, run])

const bridgeConfig = { ...config, ausdMint: AUSD_MINT, abtcMint: ABTC_MINT }
const bridges = decodeBridges(bridgeAccounts, bridgeConfig, NOW)
const current = assemble(analytics, explorer, bridges, config, NOW, perpsFixture)
const older = assemble(olderAnalytics, explorer, bridges, config, NOW, perpsFixture)
const degraded = assemble(analytics, null, bridges, config, NOW, perpsFixture)

check('meta names the build, the slowest decoder and the explorer’s last block', () => {
  assert.equal(current.meta.as_of, '2026-11-04T12:30:00.000Z')
  assert.equal(current.meta.analytics_version, '9.9.9+abcdef0')
  assert.equal(current.meta.data_revision, 21)
  assert.equal(current.meta.analytics_synced_at, '2026-11-04T12:29:10Z')
  assert.equal(current.meta.analytics_replaying, false)
  assert.equal(current.meta.explorer_indexed_at, '2026-11-04T12:29:55Z')
  assert.deepEqual(current.meta.degraded, [])
  assert.equal(current.meta.analytics_api_url, 'https://analytics.example')
  assert.equal(current.meta.history_start, '2026-11-01T00:00:00Z')
  assert.equal(current.meta.explorer_url, 'https://explorer.example')
})

check('TVL is the three components at their latest reading, each asset once', () => {
  const { overview, series } = current
  near(overview.tvl_usd, 3000 + 20600 + 15000, 'tvl_usd')
  assert.equal(overview.tvl_method, 'protocol')
  // 38,600 now against 35,000 at the same hour a day earlier.
  near(overview.tvl_change_24h_pct, (3600 / 35000) * 100, 'tvl_change_24h_pct')
  assert.deepEqual(
    series.tvl_daily.map((r) => [r.date, r.swap_usd, r.lend_usd, r.vault_usd]),
    [
      ['2026-11-01', 1000, 10000, 5000],
      ['2026-11-02', 1000, 10000, 5000],
      ['2026-11-03', 2000, 18000, 12000],
      ['2026-11-04', 3000, 20600, 15000],
    ],
  )
  // ETH has no reference price: its 2 units are left out, and named at the oracle's $2,000.
  assert.deepEqual(overview.tvl_left_out, [{ symbol: 'aETH', available_usd: 4000 }])
})

check('TVL change over 24 hours is given in dollars and for each product', () => {
  const { overview } = current
  near(overview.tvl_change_24h_usd, 3600, 'tvl_change_24h_usd')
  assert.deepEqual(
    overview.tvl_components.map((c) => [c.id, c.usd]),
    [
      ['lend', 20600],
      ['vault', 15000],
      ['swap', 3000],
    ],
  )
  // A day earlier: lending 19,000, vaults 13,500, pools 2,500.
  const [lend, vault, swap] = overview.tvl_components
  near(lend.change_24h_pct, (1600 / 19000) * 100, 'lend change')
  near(vault.change_24h_pct, (1500 / 13500) * 100, 'vault change')
  near(swap.change_24h_pct, 20, 'swap change')
})

check('volume adds pool swaps and PropAMM fills, by day and over the last 24 hours', () => {
  const { overview, series } = current
  assert.deepEqual(
    series.volume_daily.map((r) => [r.pool_usd, r.propamm_usd, r.cumulative_usd]),
    [
      [100, 50, 150],
      [0, 0, 150],
      [200, 0, 350],
      [300, 25, 675],
    ],
  )
  near(overview.pool_volume_cum_usd, 600, 'pool_volume_cum_usd')
  near(overview.propamm_volume_cum_usd, 75, 'propamm_volume_cum_usd')
  near(overview.volume_cum_usd, 675, 'volume_cum_usd')
  near(overview.pool_volume_24h_usd, 500, 'pool_volume_24h_usd')
  near(overview.propamm_volume_24h_usd, 40, 'propamm_volume_24h_usd')
  near(overview.volume_24h_usd, 540, 'volume_24h_usd')
  // The 24 hours before: 400 in pools and 50 of fills.
  near(overview.volume_prev_24h_usd, 450, 'volume_prev_24h_usd')
  assert.equal(overview.pool_swaps_24h, 12)
})

check('swap fees and credited interest are summed over the days served', () => {
  const { overview, series } = current
  near(overview.swap_fees_cum_usd, 4.5, 'swap_fees_cum_usd')
  near(overview.swap_fees_30d_usd, 4.5, 'swap_fees_30d_usd')
  near(overview.swap_fees_24h_usd, 1.5, 'swap_fees_24h_usd')
  assert.equal(overview.lender_interest_method, 'credited')
  near(overview.lender_interest_cum_usd, 0.75, 'lender_interest_cum_usd')
  near(overview.lender_interest_7d_usd, 0.75, 'lender_interest_7d_usd')
  // Credited interest is exact through now, so the open day is on the chart.
  assert.deepEqual(
    series.interest_daily.map((r) => [r.date, r.interest_usd, r.cumulative_usd]),
    [
      ['2026-11-01', 0, 0],
      ['2026-11-02', 0.5, 0.5],
      ['2026-11-03', 0, 0.5],
      ['2026-11-04', 0.25, 0.75],
    ],
  )
})

check('lending totals cover every market with a price, largest first', () => {
  const { lend } = current
  assert.deepEqual(
    lend.markets.map((m) => m.symbol),
    ['aBTC', 'primeBTC', 'aETH', 'aUSD'],
  )
  // 25,000 of BTC, 10,100 of shares, 4,000 of ETH at its oracle, 1,000 of USD.
  near(lend.supplied_usd, 40100, 'supplied_usd')
  near(lend.borrowed_usd, 5400, 'borrowed_usd')
  near(lend.available_usd, 34700, 'available_usd')
  near(lend.utilization_pct, (5400 / 40100) * 100, 'utilization_pct')
  assert.equal(lend.borrowers, 4)
  assert.equal(lend.borrow_events, 7)
  near(lend.borrow_volume_usd, 9000, 'borrow_volume_usd')
  assert.equal(lend.bad_debt_usd, 0)
})

check('debt is compared with the same hour a day earlier, and flows are net', () => {
  const { lend } = current
  // 5,400 in the latest hour against 300 + 4,200 a day earlier.
  near(lend.borrowed_change_24h_pct, 20, 'borrowed_change_24h_pct')
  near(marketOf(current, USD_BANK).net_deposits_24h_usd, 200, 'aUSD net deposits')
  near(marketOf(current, USD_BANK).net_borrowed_24h_usd, 30, 'aUSD net borrowed')
  near(marketOf(current, BTC_BANK).net_deposits_24h_usd, -500, 'aBTC net deposits')
  near(marketOf(current, BTC_BANK).net_borrowed_24h_usd, -200, 'aBTC net borrowed')
  // Priced and quiet is zero; without a reference price there is no USD flow to give.
  assert.equal(marketOf(current, SHARE_BANK).net_deposits_24h_usd, 0)
  assert.equal(marketOf(current, ETH_BANK).net_deposits_24h_usd, null)
  near(lend.net_deposits_24h_usd, -300, 'net_deposits_24h_usd')
  near(lend.net_borrowed_24h_usd, -170, 'net_borrowed_24h_usd')
})

check('a market is valued at its reference price, or at its oracle where it has none', () => {
  const usd = marketOf(current, USD_BANK)
  assert.deepEqual(usd.price, { usd: 1, source: 'fixed', as_of: null })
  near(usd.utilization_pct, 40, 'aUSD utilization')
  near(usd.borrow_apr_pct, 6, 'aUSD borrow APR')
  assert.equal(usd.borrowable, true)

  const btc = marketOf(current, BTC_BANK)
  assert.equal(btc.price?.source, 'coinbase')
  near(btc.available_usd, 20000, 'aBTC available')

  const shares = marketOf(current, SHARE_BANK)
  assert.equal(shares.vault_shares, true)
  assert.equal(shares.price?.source, 'vault')

  const eth = marketOf(current, ETH_BANK)
  assert.deepEqual(eth.price, { usd: 2000, source: 'oracle', as_of: '2026-11-04T12:00:00Z' })
  near(eth.supplied_usd, 4000, 'aETH supplied')
  assert.equal(eth.borrowable, false)
})

check('the oracle is reported beside the price for aUSD, which stays at its fixed $1', () => {
  const usd = marketOf(current, USD_BANK)
  assert.equal(usd.price?.usd, 1)
  assert.deepEqual(usd.oracle_reading, { usd: 0.9998, as_of: '2026-11-04T12:00:00Z' })
  assert.equal(usd.oracle, 'dia')
  assert.equal(usd.oracle_max_age_s, 360)
  assert.equal(usd.liquidity_account, 'usd-bank-liquidity')
  assert.deepEqual(marketOf(current, ETH_BANK).oracle_reading, { usd: 2000, as_of: '2026-11-04T12:00:00Z' })
  assert.equal(marketOf(current, ETH_BANK).oracle_max_age_s, 120)
  assert.equal(marketOf(current, BTC_BANK).oracle_reading, null)
})

check('rate history holds rates forward and leaves utilization blank on a day without deposits', () => {
  assert.deepEqual(marketOf(current, USD_BANK).rates_daily, [
    { date: '2026-11-01', utilization_pct: 20, borrow_apr_pct: 3, supply_apr_pct: 0.5 },
    { date: '2026-11-02', utilization_pct: null, borrow_apr_pct: 3, supply_apr_pct: 0.5 },
    { date: '2026-11-03', utilization_pct: 50, borrow_apr_pct: 7.000000000000001, supply_apr_pct: 3 },
    { date: '2026-11-04', utilization_pct: 40, borrow_apr_pct: 6, supply_apr_pct: 2 },
  ])
  assert.equal(marketOf(current, BTC_BANK).rates_daily.length, 2)
  assert.deepEqual(marketOf(current, SHARE_BANK).rates_daily, [])
  assert.deepEqual(marketOf(current, USD_BANK).curve[1], { utilization_pct: 80, borrow_apr_pct: 10, supply_apr_pct: 8 })
})

check('the loan book is counted by liquidation buffer, with no account named', () => {
  const book = current.lend.loan_book
  assert.ok(book)
  assert.equal(book.accounts, 4)
  assert.equal(book.wallets, 3)
  // 360 weighted against 330: 30 / 360.
  near(book.lowest_buffer_pct, (30 / 360) * 100, 'lowest_buffer_pct')
  assert.deepEqual(
    book.health_bands.map((b) => [b.id, b.accounts, b.borrowed_usd]),
    [
      ['liquidatable', 0, 0],
      ['under_10', 1, 300],
      ['from_10_to_25', 2, 300],
      ['from_25_to_50', 0, 0],
      ['over_50', 0, 0],
      ['unrated', 1, 5000],
    ],
  )
  assert.ok(!/wallet-\d/.test(JSON.stringify(current)), 'no owner address reaches the snapshot')
})

check('concentration: the largest wallet’s share of debt, and what is owed and held, by market', () => {
  const book = current.lend.loan_book
  assert.ok(book)
  near(book.debt_usd, 5600, 'debt_usd')
  // One wallet owes 5,000 of the 5,600; the next owes 400 across two accounts.
  near(book.largest_borrower_pct, (5000 / 5600) * 100, 'largest_borrower_pct')
  assert.deepEqual(book.owed, [
    { symbol: 'aUSD', usd: 5300 },
    { symbol: 'aBTC', usd: 300 },
  ])
  assert.deepEqual(book.deposited, [
    { symbol: 'aBTC', usd: 400 },
    { symbol: 'primeBTC', usd: 252.5 },
    { symbol: 'aUSD', usd: 150 },
  ])
  assert.deepEqual(book.deposited_unpriced, ['aETH'])
})

check('stress: a BTC move liquidates the accounts it tips over, whichever way it goes', () => {
  const stress = current.lend.loan_book?.stress
  assert.ok(stress)
  assert.deepEqual([stress.rated_accounts, stress.rated_debt_usd], [3, 600])
  assert.deepEqual([stress.unrated_accounts, stress.unrated_debt_usd], [1, 5000])
  // A fall tips the account holding BTC against USD debt; a rise of 30%, not
  // 20%, the one owing BTC against USD; none the one with BTC on both sides.
  assert.deepEqual(
    stress.scenarios.map((s) => [s.btc_move_pct, s.accounts, s.debt_usd]),
    [
      [-50, 1, 300],
      [-30, 1, 300],
      [-20, 1, 300],
      [-10, 1, 300],
      [0, 0, 0],
      [10, 0, 0],
      [20, 0, 0],
      [30, 1, 100],
    ],
  )
})

check('stress: nothing is published unless the unmoved book matches the loan book’s verdicts', () => {
  const [first, ...rest] = loanBook.accounts
  const disagreeing = { ...first, health: { maintenance: { ok: false, health_factor: -0.1 } } }
  const book = (accounts: typeof loanBook.accounts) =>
    assemble({ ...analytics, loanBook: { accounts } }, explorer, bridges, config, NOW).lend.loan_book
  assert.equal(book([disagreeing, ...rest])?.stress, null)
  // A build that serves the accounts without their balances.
  const bare = loanBook.accounts.map(({ balances: _, ...account }) => account)
  assert.equal(book(bare)?.stress, null)
  assert.deepEqual(book(bare)?.owed, [])
})

check('a withdrawal leaves the debt over what remains, and cannot take what is borrowed', () => {
  // 1,000 supplied, 400 borrowed: 600 can leave.
  const quarter = afterWithdrawal(1000, 400, 25)
  near(quarter.utilization_pct, (400 / 750) * 100, 'utilization after 25%')
  assert.equal(quarter.unmet_usd, 0)
  // 750 asked for: 600 leave, 400 remain and all of it is borrowed.
  const most = afterWithdrawal(1000, 400, 75)
  near(most.utilization_pct, 100, 'utilization after 75%')
  near(most.unmet_usd, 150, 'unmet after 75%')
})

check('the bridges’ settings are decoded from their accounts as the chain holds them', () => {
  assert.deepEqual(current.bridges, {
    read_at: '2026-11-04T12:30:00.000Z',
    ausd: {
      program: 'd14535a471647c7246c9ff0d79097ebef3f914b9dce2bf6cee428893b2b5c98b',
      signers_required: 1,
      paused: { minting: false, redemption_requests: false, redemption_settlement: false },
      supply_cap: 20_000_000,
      treasury_key_set: true,
      routes: [1, 2].map((id) => ({
        id,
        min_redemption: 10,
        redemption_fee: 0.1,
        deposits_enabled: true,
        redemptions_enabled: true,
      })),
    },
    abtc: {
      program: '85b49cefeec08506ef9bf0a641abe5a0d85fe584a380eb66442a3f6fe1f8ca11',
      deposit_fee_sats: 1000,
      paused: { deposits: false, withdrawals: false },
      treasury_credit_set_up: false,
    },
  })
})

check('a bridge account that is not what it should be fails the read, and the gap is named', () => {
  const [settings, asset, route1, route2, btc] = bridgeAccounts
  const decode = (accounts: typeof bridgeAccounts) => () => decodeBridges(accounts, bridgeConfig, NOW)
  // Another program's account, a missing account, another token's route, and a cut-short account.
  assert.throws(decode([{ ...settings!, owner: 'someone-else' }, asset, route1, route2, btc, null]), /owned by/)
  assert.throws(decode([settings, null, route1, route2, btc, null]), /not found/)
  assert.throws(decode([settings, asset, route1, route1, btc, null]), /route id/)
  assert.throws(decode([settings, asset, route1, route2, { ...btc!, data: btc!.data.subarray(0, 700) }, null]))
  assert.throws(() => decodeBridges(bridgeAccounts, config, NOW), /asset mint/)

  // The pause bits and an absent treasury key read as such.
  const paused = Buffer.from(settings!.data)
  paused[261] = 0b101
  const keyless = Buffer.from(asset!.data)
  keyless[44] = 0
  const changed = decodeBridges(
    [{ ...settings!, data: paused }, { ...asset!, data: keyless }, route1, route2, btc, btc],
    bridgeConfig,
    NOW,
  )
  assert.deepEqual(changed.ausd.paused, { minting: true, redemption_requests: false, redemption_settlement: true })
  assert.equal(changed.ausd.treasury_key_set, false)
  assert.equal(changed.abtc.treasury_credit_set_up, true)

  const unread = assemble(analytics, explorer, null, config, NOW, perpsFixture)
  assert.equal(unread.bridges, null)
  assert.deepEqual(unread.meta.degraded, ['bridges'])
  // Off mainnet there is nothing to read, so nothing is missing.
  assert.deepEqual(assemble(analytics, explorer, null, { ...config, archRpcUrl: null }, NOW, perpsFixture).meta.degraded, [])
})

check('the About panels quote the bridges’ settings with their read time, or say they were not read', () => {
  for (const about of [aboutAusd, aboutAbtc]) {
    const read = about(current.bridges).filter((b) => typeof b !== 'string')
    assert.equal(read.length, 1)
    assert.match(JSON.stringify(read), /settings, read from its accounts on Arch at \d\d:\d\d UTC on /)
    const unread = about(null)
    assert.ok(unread.every((b) => typeof b === 'string'))
    assert.equal(unread.filter((b) => /settings were not read from the chain at the last refresh/.test(String(b))).length, 1)
    assert.equal(unread.length, about(current.bridges).length)
  }
})

check('e-mode pairs the vault shares with BTC debt at the higher weights', () => {
  const pairings = current.lend.emode_pairings
  assert.ok(pairings)
  assert.equal(pairings.length, 1)
  const [p] = pairings
  assert.deepEqual([p.collateral, p.debt, p.asset_weight_init, p.asset_weight_maint], ['primeBTC', 'aBTC', 0.95, 0.98])
  near(p.max_ltv_pct, (0.95 / 1.25) * 100, 'max_ltv_pct')
  near(p.liquidation_ltv_pct, (0.98 / 1.1) * 100, 'liquidation_ltv_pct')
})

check('chain and token figures come from the explorer', () => {
  const { chain, tokens, series, pools } = current
  assert.ok(chain && tokens)
  assert.equal(chain.arch_block, 1_234_567)
  assert.equal(chain.btc_tip_block, 900_000)
  near(chain.tps_24h, 0.5, 'tps_24h')
  near(chain.avg_block_time_ms, 500, 'avg_block_time_ms')
  assert.equal(chain.validators_active, 5)
  near(tokens.ausd_supply, 25000, 'ausd_supply')
  near(tokens.abtc_supply, 1.5, 'abtc_supply')
  assert.equal(tokens.ausd_holders, 80)
  assert.deepEqual(
    tokens.ausd_transfers_daily.map((d) => [d.date, d.transfers, d.volume]),
    [
      ['2026-11-01', 10, 1500],
      ['2026-11-02', 0, 0],
      ['2026-11-03', 20, 3000],
      ['2026-11-04', 0, 0],
    ],
  )
  // The explorer's empty lead-in day is dropped.
  assert.equal(series.tx_daily?.[0].date, '2026-11-01')
  assert.equal(series.tx_daily?.length, 4)
  assert.equal(pools[0].pair, 'aBTC/aUSD')
  near(pools[0].tvl_usd, 3000, 'pool tvl_usd')
})

check('pools and vaults carry their activity and the vault its share price', () => {
  assert.deepEqual(current.pools, [
    {
      address: 'the-pool',
      pair: 'aBTC/aUSD',
      tvl_usd: 3000,
      volume_24h_usd: 500,
      volume_7d_usd: 2000,
      volume_30d_usd: 2500,
      swaps_24h: 12,
      fees_24h_usd: 1.5,
      fee_apr_pct: 18.25,
    },
  ])
  assert.deepEqual(current.vaults, [
    {
      address: 'the-vault',
      share_mint: 'share-mint',
      share_symbol: 'primeBTC',
      asset_symbol: 'aBTC',
      total_assets: 0.3,
      share_supply: 0.297,
      nav_per_share: 1.01,
      assets_usd: 15000,
      deposits_24h_usd: 700,
      redemptions_24h_usd: 200,
    },
  ])
})

check('program transactions: a program the explorer left out of a complete list had none', () => {
  const tx = (s: Snapshot) => s.chain?.programs.map((p) => [p.id, p.address, p.tx_24h])
  assert.deepEqual(tx(current), [
    ['swap', 'swap-program', 12],
    ['lend', 'lend-program', 9],
    ['vaults', 'vaults-program', 0],
    ['propamm', 'propamm-program', 0],
    ['perps', 'perps-program', 0],
  ])
  // Cut short, the list says nothing about a program it does not name.
  const cutShort = { ...explorer, programCounts: { counts: { 'swap-program': 12 }, complete: false } }
  assert.deepEqual(
    assemble(analytics, cutShort, bridges, config, NOW, perpsFixture).chain?.programs.map((p) => p.tx_24h),
    [12, null, null, null, null],
  )
  const unanswered = assemble(analytics, { ...explorer, programCounts: null }, bridges, config, NOW, perpsFixture)
  assert.ok(unanswered.chain?.programs.every((p) => p.tx_24h === null))
})

check('without the explorer the snapshot is served, with the gap named', () => {
  assert.deepEqual(degraded.meta.degraded, ['explorer'])
  assert.equal(degraded.chain, null)
  assert.equal(degraded.tokens, null)
  assert.equal(degraded.series.tx_daily, null)
  near(degraded.overview.tvl_usd, 38600, 'tvl_usd without the explorer')
  // No token list to name a mint from: the market shows its abbreviated mint.
  assert.equal(marketOf(degraded, USD_BANK).symbol, 'usd-…mint')
})

check('older build: lending TVL is rebuilt without the vault-share bank', () => {
  const { overview, series } = older
  assert.equal(older.meta.data_revision, 16)
  assert.equal(overview.tvl_method, 'rebuilt')
  assert.deepEqual(overview.tvl_left_out, [])
  // Closed days: USD + BTC + ETH at its daily oracle price. The open day: the
  // markets now, ETH at 2 × $2,000, beside the pool and the vault now.
  assert.deepEqual(
    series.tvl_daily.map((r) => [r.swap_usd, r.lend_usd, r.vault_usd]),
    [
      [1000, 9400, 5000],
      [1000, 9400, 5000],
      [2000, 21300, 12000],
      [3000, 24600, 15000],
    ],
  )
  near(overview.tvl_usd, 42600, 'tvl_usd')
  // Hourly totals less the share bank: 28,500 now against 26,000 a day earlier.
  near(overview.tvl_change_24h_pct, (2500 / 26000) * 100, 'tvl_change_24h_pct')
  near(overview.tvl_change_24h_usd, 2500, 'tvl_change_24h_usd')
  // Lending without the share bank: 20,600 − 10,100 now against 19,000 − 9,000.
  near(overview.tvl_components[0].change_24h_pct, 5, 'lend change')
  near(overview.tvl_components[0].usd, 24600, 'lend component')
})

check('older build: pool swaps alone, interest estimated through the last closed day', () => {
  const { overview, series, lend } = older
  assert.equal(overview.propamm_volume_cum_usd, null)
  assert.equal(overview.propamm_volume_24h_usd, null)
  near(overview.volume_cum_usd, 600, 'volume_cum_usd')
  near(overview.volume_24h_usd, 500, 'volume_24h_usd')
  near(overview.volume_prev_24h_usd, 400, 'volume_prev_24h_usd')
  assert.ok(series.volume_daily.every((r) => r.propamm_usd === null))
  assert.equal(overview.lender_interest_method, 'estimated')
  near(overview.lender_interest_cum_usd, 0.5, 'lender_interest_cum_usd')
  assert.equal(series.interest_daily.length, 3)
  assert.equal(lend.loan_book, null)
  assert.equal(lend.emode_pairings, null)
})

check('trade valuation is worded for the analytics revision: closing prices from 28, either price below it', () => {
  // The fixture build is at revision 21, where a trade may or may not have
  // been valued again after its hour ended.
  const below = liveDefinitions(current)
  assert.match(below.volume.long, /when it last valued the trade/)
  assert.match(below.volume.long, /the chart then showed \$40\.25/)
  assert.doesNotMatch(below.volume.long, /once that hour has ended/)
  assert.match(below.loansIssued.short, /each at a price from the hour it was drawn in\.$/)
  assert.match(below.loansIssued.long, /: a price from the hour it was drawn in\.$/)

  const from = liveDefinitions({ ...current, meta: { ...current.meta, data_revision: 28 } })
  assert.match(from.volume.long, /the closing price of the trade’s hour once that hour has ended/)
  assert.match(from.volume.long, /the chart shows \$40\.23/)
  assert.doesNotMatch(from.volume.long, /when it last valued the trade/)
  assert.match(from.loansIssued.short, /each at the closing price of the hour it was drawn in, or the price so far/)
  assert.match(from.loansIssued.long, /: the closing price of the hour it was drawn in, or the price so far/)
})

check('perps metrics: prices, OI, 24h volume, funding APR, spread, leverage, and on-chain vault balance', () => {
  const p = current.perps
  assert.ok(p)
  assert.equal(current.meta.perps_api_url, 'https://perps.example')
  near(p.gross_open_interest_usd, 500, 'gross_open_interest_usd')
  near(p.long_open_interest_usd, 240, 'long_open_interest_usd')
  near(p.short_open_interest_usd, 260, 'short_open_interest_usd')
  near(p.net_notional_usd, 380, 'net_notional_usd')
  near(p.maker_equity_usd, 10_000, 'maker_equity_usd')
  near(p.maker_requirement_usd, 40, 'maker_requirement_usd')
  near(p.unnetted_requirement_usd, 25, 'unnetted_requirement_usd')
  near(p.insurance_fund_usd, 5, 'insurance_fund_usd')
  near(p.fees_collected_usd, 12.5, 'fees_collected_usd')
  near(p.volume_24h_usd, 25_000, 'volume_24h_usd')
  near(p.crypto_volume_24h_usd, 20_000, 'crypto_volume_24h_usd')
  near(p.tradfi_volume_24h_usd, 5_000, 'tradfi_volume_24h_usd')
  near(p.crypto_oi_usd, 300, 'crypto_oi_usd')
  near(p.tradfi_oi_usd, 200, 'tradfi_oi_usd')
  assert.equal(p.crypto_markets, 1)
  assert.equal(p.tradfi_markets, 1)
  assert.equal(p.markets_with_oi, 2)
  assert.equal(p.markets_with_volume_24h, 2)
  assert.equal(p.accounts, 20)
  assert.equal(p.open_orders, 3)
  assert.equal(p.settle_seq, 500)
  assert.equal(p.build_sha, 'deadbeef1234567890')

  const btc = p.markets.find((m) => m.symbol === 'BTC-PERP')
  assert.ok(btc)
  assert.equal(btc.market_class, 'crypto')
  assert.equal(btc.underlying, 'coin')
  near(btc.mark_price_usd, 60_000, 'BTC mark price')
  near(btc.change_24h_pct, 20, 'BTC 24h change')
  near(btc.spread_bps, 2, 'BTC top spread bps')
  near(btc.quoted_depth_usd, 120_000, 'BTC quoted depth')
  near(btc.funding_rate_hr_pct, 0.001, 'BTC funding hr %')
  near(btc.funding_rate_8h_pct, 0.008, 'BTC funding 8h %')
  near(btc.funding_rate_apr_pct, 8.76, 'BTC funding APR %')
  near(btc.open_interest_usd, 300, 'BTC OI')
  near(btc.net_skew_usd, 180, 'BTC net skew')
  assert.equal(btc.max_leverage, 20)
  assert.equal(btc.taker_fee_bps, 2)
  assert.equal(btc.liquidation_fee_bps, 50)

  const nvda = p.markets.find((m) => m.symbol === 'NVDA-PERP')
  assert.ok(nvda)
  assert.equal(nvda.market_class, 'tradfi')
  assert.equal(nvda.underlying, 'stock')
  near(nvda.mark_price_usd, 100, 'NVDA mark price')
  near(nvda.spread_bps, 10, 'NVDA spread bps')
  near(nvda.funding_rate_apr_pct, -4.38, 'NVDA funding APR %')
  assert.equal(nvda.max_leverage, 10)

  assert.equal(p.funding_history.length, 1)
  assert.equal(p.funding_history[0].symbol, 'BTC-PERP')
  assert.equal(p.funding_history[0].points.length, 2)
  near(p.funding_history[0].points[1].rate_apr_pct, 8.76, 'BTC funding point APR')

  assert.ok(p.on_chain)
  near(p.on_chain.total_balance_usd, 12_500, 'on-chain total_balance_usd')
  assert.equal(p.on_chain.settle_seq, 500)
  assert.equal(p.on_chain.withdraw_delay_s, 86_400)
  assert.equal(p.on_chain.paused, false)
})

check('perps fails closed on bad on-chain account and names degraded when engine does not answer', () => {
  assert.throws(
    () => decodePerpsExchange(makeExchangeAccount({ owner: 'wrong-owner' }), PERPS_PROGRAM, PERPS_MINT, 6, NOW),
    /owned by/,
  )
  assert.throws(
    () => decodePerpsExchange(makeExchangeAccount({ mint: 'ff'.repeat(32) }), PERPS_PROGRAM, PERPS_MINT, 6, NOW),
    /collateral mint/,
  )
  const truncated = makeExchangeAccount()
  assert.throws(
    () => decodePerpsExchange({ ...truncated, data: truncated.data.subarray(0, 100) }, PERPS_PROGRAM, PERPS_MINT, 6, NOW),
    /length/,
  )
  const missingPerps = assemble(analytics, explorer, bridges, config, NOW, null)
  assert.equal(missingPerps.perps, null)
  assert.deepEqual(missingPerps.meta.degraded, ['perps'])
  // When perps is explicitly disabled via config, leaving it out is not degraded.
  const disabled = assemble(analytics, explorer, bridges, { ...config, perpsBaseUrl: null }, NOW, null)
  assert.equal(disabled.perps, null)
  assert.deepEqual(disabled.meta.degraded, [])
})

check('theya holdings are parsed from /v1/prime-transparency with scan metadata and asset mix', () => {
  const theya = parseTheya(primeTransparencyFixture, theyaSourceUrl)
  assert.equal(theya.status, 'available')
  near(theya.btc, 1000.25, 'theya btc')
  assert.equal(theya.btc_raw, '1000.25000000')
  near(theya.usd, 50_012_500, 'theya usd')
  near(theya.btc_price_usd, 50_000, 'theya btc_price_usd')
  near(theya.total_assets_usd, 50_122_500, 'combined total_assets_usd')
  near(theya.total_assets_change_24h_pct, -1.25, 'combined 24h pct')
  assert.equal(theya.total_assets_change_24h_estimated, false)
  near(theya.btc_24h_ago, 1000, 'theya btc_24h_ago')
  near(theya.btc_change_24h, 0.25, 'theya btc_change_24h')
  assert.equal(theya.address_count, 3614)
  assert.equal(theya.btc_tip_start, 900000)
  assert.equal(theya.btc_tip_end, 900006)
  assert.equal(theya.unconfirmed_outputs, 2)
  assert.equal(theya.scan_started_at, '2026-11-04T10:00:00Z')
  assert.equal(theya.scan_completed_at, '2026-11-04T11:00:00Z')
  assert.equal(theya.job_status, 'success')
  assert.equal(theya.job_error, null)
  assert.deepEqual(theya.user_stats, {
    total_users: 4200,
    active_vaults: 3100,
    funded_vaults: 1450,
    funded_users: 1280,
    active_users_24h: 42,
    active_users_7d: 195,
    active_users_30d: 540,
    reported_at: '2026-11-04T10:00:00Z',
    checked_at: '2026-11-04T11:00:00Z',
  })
  assert.deepEqual(
    theya.composition.map((p) => [p.key, p.usd, p.btc]),
    [
      ['theya', 50_012_500, 1000.25],
      ['ausd', 25_000, null],
      ['abtc', 75_000, 1.5],
      ['other', 10_000, null],
    ],
  )
  const theyaCfg = { ...config, theyaApiBaseUrl: 'https://analytics.example' }
  const withTheya = assemble(analytics, explorer, bridges, theyaCfg, NOW, perpsFixture, theya)
  assert.deepEqual(withTheya.meta.degraded, [])
  assert.equal(withTheya.theya?.btc, 1000.25)
  const withoutTheya = assemble(analytics, explorer, bridges, theyaCfg, NOW, perpsFixture, null)
  assert.deepEqual(withoutTheya.meta.degraded, ['theya'])
  assert.equal(withoutTheya.theya, null)
})

check('theya stale zero is treated as unread pending rather than 0 BTC, and failed scans are surfaced', () => {
  const staleZero = parseTheya(
    {
      ...primeTransparencyFixture,
      fields: {
        ...primeTransparencyFixture.fields,
        T01: { value: '0', status: 'stale', as_of: null, notes: [] },
        T02: { value: '0', status: 'stale', as_of: null, notes: [] },
      },
      ingestion: [{ job: 'theya', status: 'failed', completed_at: null, detail: { error: 'indexer timed out' } }],
    },
    theyaSourceUrl,
  )
  assert.equal(staleZero.status, 'stale')
  assert.equal(staleZero.btc, null)
  assert.equal(staleZero.usd, null)
  assert.equal(staleZero.job_status, 'failed')
  assert.equal(staleZero.job_error, 'indexer timed out')
  assert.equal(staleZero.composition.find((p) => p.key === 'theya')?.usd, null)
  assert.throws(() => parseTheya({} as never, theyaSourceUrl), /missing fields/)

  assert.equal(loadConfig({}).theyaApiBaseUrl, 'https://analytics.arch.network')
  assert.equal(loadConfig({ ARCH_NETWORK: 'testnet' }).analyticsBaseUrl, 'https://analytics.dev.arch.network')
  assert.equal(loadConfig({ ARCH_NETWORK: 'testnet' }).theyaApiBaseUrl, null)
  assert.equal(loadConfig({ PRIME_TRANSPARENCY_API_BASE: 'off' }).theyaApiBaseUrl, null)
  assert.equal(
    loadConfig({ PRIME_TRANSPARENCY_API_BASE: 'https://custom.example/' }).theyaApiBaseUrl,
    'https://custom.example',
  )
})

check('nothing under server/ or api/ imports from scripts/, where the fixtures are', () => {
  assert.deepEqual(importsInto(fileURLToPath(new URL('..', import.meta.url)), ['server', 'api'], 'scripts'), [])
})

check('protocol users and funded wallets are projected from /v1/protocol/users with a /v1/programs fallback', () => {
  const u = current.users
  assert.ok(u)
  assert.equal(u.method, 'protocol')
  assert.equal(u.summary.total_users, 500)
  assert.equal(u.summary.dau, 60)
  near(u.summary.dau_change_pct, 20, 'dau_change_pct')
  assert.equal(u.summary.funded_wallets, 200)
  near(u.summary.funded_share_pct, 40, 'funded_share_pct')
  assert.deepEqual(u.funded_by_product, {
    lend_suppliers: 120,
    lend_borrowers: 40,
    vault_holders: 65,
    clamm_lps: 30,
    perps_accounts: 20,
  })
  assert.equal(u.daily.length, 4)
  assert.deepEqual(u.daily[3], { date: '2026-11-04', active: 60, new_users: 15, cumulative: 500 })

  // Older build without /v1/protocol/users falls back to decoded /v1/programs rows.
  const fallback = assemble({ ...analytics, protocolUsers: null }, explorer, bridges, config, NOW, perpsFixture).users
  assert.ok(fallback)
  assert.equal(fallback.method, 'programs_fallback')
  assert.equal(fallback.summary.total_users, 570)
  assert.equal(fallback.summary.dau, 65)
  near(fallback.summary.dau_change_pct, ((65 - 52) / 52) * 100, 'fallback dau_change_pct')
  assert.equal(fallback.summary.funded_wallets, null)
  assert.equal(fallback.funded_by_product, null)
  assert.equal(fallback.daily.length, 0)

  // Older build serving neither route leaves users null.
  assert.equal(older.users, null)
})

const ladderMarket = { market: 0, lots_per_unit: 1_000_000, index_price: 60_000, bid: 59_994, ask: 60_006, max_order_lots: 10_000_000 }
const curve = (impact_k: number): ArchMakerQuotes => ({
  market: 0,
  lots_per_unit: 1_000_000,
  max_lots: 10_000_000,
  model: { mid: 60_000, buy_bps: 1, sell_bps: 1, bps_per_100k: 0, impact_k },
})

check('the v1 ladder is rebuilt from the v2 price and the maker curve, the market’s own price first', () => {
  const levels = archLadder(ladderMarket, curve(0.01), 6)
  // $1,000 of BTC at $60,000 is 16,667 lots; then 5, 10 and 25 of that, then the largest order.
  assert.deepEqual(levels.map((l) => l.max_lots), [16_667, 83_335, 166_670, 416_675, 10_000_000])
  assert.deepEqual(levels[0], { max_lots: 16_667, bid: 59_994, ask: 60_006 })
  for (let i = 1; i < levels.length; i++) {
    assert.ok(levels[i].bid <= levels[i - 1].bid && levels[i].ask >= levels[i - 1].ask, `rung ${i} is no better than the one before`)
  }
})

check('the rebuilt ladder ends at the largest clip inside the engine’s 2% band', () => {
  const levels = archLadder(ladderMarket, curve(0.5), 6)
  const last = levels[levels.length - 1]
  // 1 bp + 0.5 * sqrt(notional) bps reaches 200 bps at a notional of $158,404: 2,640,066 lots at $60,000.
  assert.ok(Math.abs(last.max_lots - 2_640_066) <= 2, `edge at ${last.max_lots}`)
  assert.ok(last.ask <= 61_200 && last.bid >= 58_800, 'the edge is priced inside the band')
  assert.deepEqual(levels.slice(0, -1).map((l) => l.max_lots), [16_667, 83_335, 166_670, 416_675])
})

check('the rebuilt ladder is the market’s price alone for a curve that narrows, and empty without a price or with a stale lot', () => {
  assert.deepEqual(archLadder(ladderMarket, curve(-0.01), 6), [{ max_lots: 16_667, bid: 59_994, ask: 60_006 }])
  assert.deepEqual(archLadder({ ...ladderMarket, bid: null, ask: null }, curve(0.01), 6), [])
  assert.deepEqual(archLadder(ladderMarket, { ...curve(0.01), lots_per_unit: 100_000 }, 6), [])
  assert.deepEqual(archLadder(ladderMarket, { ...curve(0.01), model: null }, 6), [])
  assert.deepEqual(archLadder(ladderMarket, null, 6), [])
})

const D1 = Date.parse('2026-11-02T00:00:00Z')
const D2 = D1 + DAY_MS
const D3 = D2 + DAY_MS

/** An engine whose daily candles are `candles[market]`, keeping each path it is asked for; a market listed in `fail` does not answer. */
function candleEngine(candles: Record<number, { t: number; v?: number | null }[]>, fail = new Set<number>()) {
  const asked: string[] = []
  const get: GetJson = async <T,>(path: string) => {
    asked.push(path)
    const market = Number(/market=(\d+)/.exec(path)?.[1])
    if (fail.has(market)) throw new Error(`market ${market} did not answer`)
    const limit = Number(/limit=(\d+)/.exec(path)?.[1])
    return candles[market].slice(-limit) as T
  }
  return { get, asked }
}

check('perps daily volume reads each market’s history once, then rereads only the open days of markets that traded', async () => {
  const read = dailyVolumeReader()
  const engine = candleEngine({
    0: [{ t: D1, v: 0 }, { t: D2, v: 1_000_000 }],
    1: [{ t: D1, v: 0 }, { t: D2, v: 3_000_000 }],
  })
  const markets = [{ market: 0, volume_24h: 5 }, { market: 1, volume_24h: 0 }]
  assert.deepEqual(await read(engine.get, markets), [[D2, 4_000_000]], 'days before anything traded are left out')
  assert.deepEqual(engine.asked, ['/v2/candles?market=0&interval=1d&limit=1000', '/v2/candles?market=1&interval=1d&limit=1000'])

  engine.asked.length = 0
  const later = candleEngine({ 0: [{ t: D2, v: 2_000_000 }, { t: D3, v: 500_000 }], 1: [] })
  assert.deepEqual(await read(later.get, markets), [[D2, 5_000_000], [D3, 500_000]])
  assert.deepEqual(later.asked, ['/v2/candles?market=0&interval=1d&limit=2'], 'a market with no 24h volume is not reread')
})

check('perps daily volume is null until every market is read, and a day without a whole count reads as null', async () => {
  const read = dailyVolumeReader()
  const candles = { 0: [{ t: D1, v: 7_000_000 }, { t: D3, v: 1_000_000 }], 1: [{ t: D1, v: 1_000_000 }, { t: D3 }] }
  const markets = [{ market: 0, volume_24h: null }, { market: 1, volume_24h: 1 }]
  assert.equal(await read(candleEngine(candles, new Set([1])).get, markets), null)
  assert.deepEqual(
    await read(candleEngine(candles).get, markets),
    [[D1, 8_000_000], [D2, 0], [D3, null]],
    'a day no market has a candle for counts zero',
  )
})

check('perps daily volume in the snapshot is in USD by UTC day', () => {
  assert.deepEqual(current.perps?.volume_daily, [
    { date: '2026-11-02', volume_usd: 30_000 },
    { date: '2026-11-03', volume_usd: null },
    { date: '2026-11-04', volume_usd: 12.5 },
  ])
})

// What perps accounts hold, as an analytics build that serves it does: 12,000
// before any supply moves there, 11,000 the day before.
const withPerps = (daily: (string | null)[], hourly: (string | null)[], lend?: { daily: string; hourly: string }) => {
  const column = (rows: ChartRow[], perps: (string | null)[], lending?: string): ChartRow[] =>
    rows.map((row, i) => ({
      ...row,
      ...(lending !== undefined && i === rows.length - 1 && { lend_available_usd: lending }),
      perps_collateral_usd: perps[i],
    }))
  return {
    ...analytics,
    tvlDaily: column(analytics.tvlDaily, daily, lend?.daily),
    tvlHourly: column(analytics.tvlHourly, hourly, lend?.hourly),
  }
}
const countingPerps = { ...config, tvlCountsPerps: true }
const snapshotOf = (a: AnalyticsData, cfg: Config) => assemble(a, explorer, bridges, cfg, NOW, perpsFixture)
const beforeMove = withPerps([null, '11000', '12000'], ['11000', '11000', '11000', '12000'])

check('perps in TVL: nothing changes until it is asked for and analytics serves it', () => {
  assert.equal(loadConfig({}).tvlCountsPerps, false)
  assert.equal(loadConfig({ TVL_COUNTS_PERPS: '' }).tvlCountsPerps, false)
  for (const on of ['true', 'TRUE', 'true ']) assert.equal(loadConfig({ TVL_COUNTS_PERPS: on }).tvlCountsPerps, true)
  for (const typo of ['1', 'yes', 'ture']) assert.throws(() => loadConfig({ TVL_COUNTS_PERPS: typo }), /TVL_COUNTS_PERPS/)
  assert.deepEqual(snapshotOf(beforeMove, config), current)
  // Asked for and not served: the same figures, with the gap named.
  const unserved = (s: Snapshot) => ({ ...s, meta: { ...s.meta, degraded: ['perps_tvl'] } })
  assert.deepEqual(snapshotOf(analytics, countingPerps), unserved(current))
  assert.deepEqual(snapshotOf({ ...beforeMove, tvlDaily: analytics.tvlDaily }, countingPerps), unserved(current))
  assert.deepEqual(snapshotOf(olderAnalytics, countingPerps), unserved(older))
  const definition = liveDefinitions(current)
  assert.match(definition.tvl.short, /un-borrowed Arch Lend liquidity and vault assets, each asset/)
  assert.doesNotMatch(definition.tvl.long, /Perps/)
  assert.match(definition.perpsVaultCollateral.short, /Kept separate from protocol TVL/)
})

check('perps in TVL: a supply moving there from lending is counted before, during and after, once', () => {
  // 10,000 of lending's 20,600 moves in two halves; prices and all else stand still.
  const states = [
    { a: beforeMove, lend: 20600, perps: 12000 },
    { a: withPerps([null, '11000', '17000'], ['11000', '11000', '11000', '17000'], { daily: '15600', hourly: '15600' }), lend: 15600, perps: 17000 },
    { a: withPerps([null, '11000', '22000'], ['11000', '11000', '11000', '22000'], { daily: '10600', hourly: '10600' }), lend: 10600, perps: 22000 },
  ]
  for (const { a, lend, perps } of states) {
    const { meta, overview, series } = snapshotOf(a, countingPerps)
    assert.deepEqual(meta.degraded, [])
    near(overview.tvl_usd, 38600 + 12000, 'tvl_usd')
    assert.deepEqual(
      overview.tvl_components.map((c) => [c.id, c.usd]),
      [
        ['lend', lend],
        ['vault', 15000],
        ['swap', 3000],
        ['perps', perps],
      ],
    )
    // 35,000 and 11,000 a day earlier: the day's own 3,600 and 1,000, nothing from the move.
    near(overview.tvl_change_24h_usd, 4600, 'tvl_change_24h_usd')
    near(overview.tvl_change_24h_pct, (4600 / 46000) * 100, 'tvl_change_24h_pct')
    // Every day counts it, so turning it on puts no step in the chart.
    assert.deepEqual(
      series.tvl_daily.map((r) => r.perps_usd),
      [0, 0, 11000, perps],
    )
  }
  // Not counted, the same move reads as 10,000 leaving.
  near(snapshotOf(states[2].a, config).overview.tvl_usd, 28600, 'tvl_usd without perps')
})

check('perps in TVL: while something held there has no price, the total holds its last whole reading', () => {
  // 10,000 has left lending, and what it became in perps has no price.
  const lend = { daily: '10600', hourly: '10600' }
  const totals = (s: Snapshot) => s.series.tvl_daily.map((r) => r.swap_usd + r.lend_usd + r.vault_usd + (r.perps_usd ?? 0))

  // Unpriced since this hour: the hour before stands for today, all of it.
  const thisHour = { ...beforeMove.tvlHourly[3], t: '2026-11-04T13:00:00Z', lend_available_usd: '10600', perps_collateral_usd: null }
  const held = snapshotOf(
    { ...withPerps([null, '11000', null], [], lend), tvlHourly: [...beforeMove.tvlHourly, thisHour] },
    countingPerps,
  )
  near(held.overview.tvl_usd, 50600, 'tvl_usd')
  near(held.overview.tvl_change_24h_usd, 4600, 'tvl_change_24h_usd')
  assert.deepEqual(totals(held), [16000, 16000, 43000, 50600])
  assert.deepEqual(held.meta.degraded, ['perps_tvl'])

  // Unpriced all day: yesterday's close stands, and no change is given.
  const allDay = snapshotOf(withPerps([null, '11000', null], ['11000', '11000', '11000', null], lend), countingPerps)
  near(allDay.overview.tvl_usd, 43000, 'tvl_usd')
  assert.equal(allDay.overview.tvl_change_24h_usd, null)
  assert.deepEqual(totals(allDay), [16000, 16000, 43000, 43000])

  // No hourly figure at all: the total still counts perps, with no change given.
  const hourlyLess = snapshotOf({ ...beforeMove, tvlHourly: analytics.tvlHourly }, countingPerps)
  near(hourlyLess.overview.tvl_usd, 50600, 'tvl_usd')
  assert.equal(hourlyLess.overview.tvl_change_24h_usd, null)
  assert.deepEqual(totals(hourlyLess), [16000, 16000, 43000, 50600])
})

check('perps in TVL: the definitions say it is counted, and whose money it includes', () => {
  const counted = snapshotOf(beforeMove, countingPerps)
  const { tvl, perpsVaultCollateral } = liveDefinitions(counted)
  assert.match(tvl.short, /vault assets and Arch Perps collateral, each asset/)
  assert.match(tvl.long, /market maker, fee and insurance balances/)
  assert.match(tvl.long, /past days included/)
  assert.match(perpsVaultCollateral.short, /Counted in protocol TVL/)
  const listed = (s: Snapshot) => definitionEntries(s).filter((d) => d.id === 'perps-vault-collateral')
  assert.deepEqual(listed(counted), [perpsVaultCollateral])
  assert.equal(definitionEntries(counted).length, definitionEntries(current).length)
})

let failed = 0
for (const [name, run] of checks) {
  try {
    await run()
    console.log(`ok    ${name}`)
  } catch (err) {
    failed++
    console.log(`FAIL  ${name}\n      ${err instanceof Error ? err.message : String(err)}`)
  }
}
console.log(`\n${checks.length - failed} of ${checks.length} checks passed`)
process.exit(failed === 0 ? 0 : 1)
