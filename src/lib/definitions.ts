import type { EmodePairing, Snapshot } from '../data/snapshot'
import { fmtList, fmtPct, fmtUsd } from './format'
import { perpsDefinitionList } from './perpsDefinitions'
import { theyaDefinitions } from './theyaDefinitions'

// Definitions of the live metrics, worded to match how each number is
// computed upstream, in two layers. `short` sits beside the number: what it
// is, what it leaves out, where it comes from. `long` is the full account, on
// the Methodology page under the anchor `id`. The launch-spec copy for
// modules that are not live yet stays in `tooltips.ts`.

export interface Definition {
  /** The anchor on the Methodology page. */
  id: string
  term: string
  short: string
  long: string
}

/** Definitions that hold whatever analytics build the dashboard reads. */
export const definitions = {
  swapFees: {
    id: 'swap-fees',
    term: 'Swap fees',
    short: 'Fees traders paid in Arch Swap pools, before the split between liquidity providers and the protocol. PropAMM fills are not pool trades and add nothing here.',
    long: 'Fees paid by traders on Arch Swap pools, before the split between liquidity providers and the protocol. Each fee is valued as its swap is, at the hourly price described under Trading volume. PropAMM fills are not pool trades and add nothing here.',
  },
  tradingFees: {
    id: 'trading-fees',
    term: 'Trading fees',
    short: 'Taker fees collected by Arch Perps and fees paid in Arch Swap pools, to date. PropAMM fills carry no separate fee and add nothing here.',
    long: 'Two figures added together: the balance of the Arch Perps fee account, which taker fees are paid into, and the fees traders have paid in Arch Swap pools, before the split between liquidity providers and the protocol. Perps liquidation fees go to the insurance fund and are not included. Neither are interest paid by borrowers and vault fees. PropAMM fills carry no separate fee and add nothing here.',
  },
  abtcSupply: {
    id: 'abtc-supply',
    term: 'aBTC supply',
    short: 'aBTC in existence on Arch now. Lending and vault totals can add up to more: lent aBTC is counted again when it is deposited again, and a vault’s assets include BTC held off Arch.',
    long: 'aBTC in existence on Arch now, from the Arch Explorer. The amounts products report can add up to more than this. Arch Lend’s supplied total includes aBTC that has since been borrowed, which can be deposited again and counted again; the unborrowed amount shown here does not. primeBTC’s recorded assets include BTC its strategy holds off Arch, for which no aBTC exists.',
  },
  utilization: {
    id: 'utilization',
    term: 'Utilization',
    short: 'Borrowed divided by supplied. History shows each day’s time-weighted average.',
    long: 'Borrowed amount divided by supplied amount. Rate and utilization history shows each day’s time-weighted average. Utilization is averaged over the part of the day the market held deposits, so on the day of a market’s first deposit it covers only the time after that deposit, while the rates beside it also count the earlier hours, when they were zero. A day on which the market held no deposits at all has no utilization, and the line is left blank there.',
  },
  availableLiquidity: {
    id: 'available-liquidity',
    term: 'Available liquidity',
    short: 'Supplied funds not currently borrowed: what can be withdrawn, or borrowed where the market allows it.',
    long: 'Supplied funds not currently borrowed. They can be withdrawn, or borrowed where the market allows borrowing.',
  },
  debt: {
    id: 'debt-outstanding',
    term: 'Debt outstanding',
    short: 'What Arch Lend accounts owe now, in USD, across the markets with a price. The change compares this hour with the same hour a day earlier.',
    long: 'USD value of everything borrowed from Arch Lend and not yet repaid, summed over the markets that have a price. The 24-hour change compares the debt in the current hour with the debt in the same hour a day earlier, each taken as the hour’s average, over the markets that carry debt now. Debt in aBTC is valued at the BTC price of its hour, so the change includes the price move as well as borrowing and repayment.',
  },
  netFlows: {
    id: 'net-flows',
    term: 'Net flows, 24 h',
    short: 'Deposits less withdrawals over the last 24 hours. Net, because one transaction can move the same funds in and out.',
    long: 'For Arch Lend: deposits less withdrawals, and borrows less repayments, over the last 24 hours. For vaults: deposits less redemptions over the same period. Each is valued as a trade is, at the hourly price described under Trading volume. The figures are net because gross flows overstate activity: a single transaction can deposit and withdraw, or borrow and repay, the same funds. A market whose token has no reference price has no USD flow and is left out.',
  },
  badDebt: {
    id: 'bad-debt',
    term: 'Bad debt',
    short: 'Debt written off through bankruptcies, where an account’s collateral did not cover what it owed.',
    long: 'Debt written off through bankruptcies, where an account’s collateral did not cover what it owed.',
  },
  riskWeights: {
    id: 'risk-weights',
    term: 'Collateral and liability weights',
    short: 'A deposit counts toward borrowing power at its collateral weight; a debt counts against it at its liability weight. Liquidation is judged at maintenance weights.',
    long: 'Arch Lend is cross-margin. A deposit counts toward borrowing power at its collateral weight, and a debt counts against it at its liability weight. Initial weights apply when borrowing or withdrawing. An account can be liquidated once its debts at maintenance weights reach its deposits at maintenance weights.',
  },
  liquidationBuffer: {
    id: 'liquidation-buffer',
    term: 'Liquidation buffer',
    short: 'How far the value of an account’s collateral can fall, its debt unchanged, before it can be liquidated. At Arch Prime Analytics’ reference prices, not the program’s oracle.',
    long: 'How far the value of an account’s collateral can fall, with its debt unchanged, before the account can be liquidated: its deposits at maintenance weights less its debts at maintenance weights, as a share of those deposits. Computed by Arch Prime Analytics at its reference prices, which can differ slightly from the oracle prices the program liquidates at.',
  },
  concentration: {
    id: 'borrower-concentration',
    term: 'Largest borrower’s share of debt',
    short: 'The debt of the wallet that owes the most, its accounts taken together, as a share of all debt in Arch Lend. The wallet is not named.',
    long: 'The debt of the wallet that owes the most, as a share of everything owed in Arch Lend now. A wallet can hold several lending accounts; they are added together. Debt in a token with no reference price is not counted. The wallet is not named here. Beside it, the page shows what the accounts in debt owe and what they hold on deposit, by token, at reference prices: all their deposits, whether or not the program counts them as collateral.',
  },
  stress: {
    id: 'btc-stress',
    term: 'BTC price stress test',
    short: 'The debt in accounts that could be liquidated after a move in the BTC price, with nothing else changing. A calculation on today’s loan book, not a forecast.',
    long: 'For each move in the BTC price, the debt of the accounts that could then be liquidated. Each account is taken whole, as the program judges it: all its deposits at their maintenance collateral weights against all its debts at their maintenance liability weights, with the weights the program applies to that account, e-mode included. It can be liquidated once the weighted debts reach the weighted deposits. The assumptions: aBTC and primeBTC move one for one with BTC; aUSD and primeUSD stay at $1; a deposit of a token with no collateral weight counts for nothing toward an account’s health, whatever its price does, so it plays no part; values are at Arch Prime Analytics’ reference prices, not the program’s oracle, which applies a price bias against the account, so the results are slightly optimistic; and the loan book is held still, with no repayment, no new borrowing, no interest and no liquidation setting off another. Moves run both ways because aBTC is borrowed as well as deposited: a rise increases what those accounts owe. Debt is shown at today’s prices in every row. An account with no health reading is not rated and is in no row; its debt is reported beside the table. The test is published only while its unmoved case comes out exactly as the loan book’s own verdicts.',
  },
  withdrawal: {
    id: 'liquidity-after-withdrawal',
    term: 'Liquidity after a withdrawal',
    short: 'Utilization if depositors withdrew a stated share of a market’s deposits, the debt unchanged. Only what is not borrowed can leave.',
    long: 'What a market’s utilization would be if depositors withdrew a stated share of its deposits and the debt stayed as it is: borrowed, divided by what would remain supplied. Only funds that are not borrowed can be withdrawn, so a request larger than the available liquidity is met in part, utilization reaches 100%, and the rest waits until borrowers repay. Arithmetic on the supplied and borrowed figures shown; it says nothing about how likely such a withdrawal is. Above a market’s optimal utilization its borrow rate rises steeply, which is meant to draw repayments and new deposits.',
  },
  oracle: {
    id: 'oracle',
    term: 'Oracle and maximum age',
    short: 'The price source the Arch Lend program is configured with for a market, and the oldest price it accepts from it.',
    long: 'Each Arch Lend market is configured with a price source (its oracle) and a maximum age. The program values the market’s deposits and debts at that oracle, and refuses a price older than the maximum age. Both are read from the market’s configuration on chain. This page values balances at Arch Prime Analytics’ reference prices instead, and names the oracle so the two can be told apart.',
  },
  vaultAssets: {
    id: 'vault-assets',
    term: 'Vault assets',
    short: 'What the vault records as its total assets: its reserve on Arch plus the balance it records as deployed by its manager.',
    long: 'What each vault records as its total assets: the tokens in its reserve account on Arch plus the balance it records as deployed by its manager. The second part cannot be read from a token account, so a vault’s assets can exceed its reserve balance. Each vault’s recorded assets also include 999 base units of its asset (0.00000999 aBTC in primeBTC, 0.000999 aUSD in primeUSD) that were transferred into its reserve on 20 October 2026, while the vault had no shares outstanding. No share has a claim on them, so recorded assets exceed shares × NAV per share by about that much, worth $0.74 and $0.001 at the prices of 11 November 2026.',
  },
  navPerShare: {
    id: 'nav-per-share',
    term: 'NAV per share',
    short: 'The vault’s assets per share, by the vault program’s own conversion. Vault shares are valued at it.',
    long: 'A vault’s net asset value per share, by the vault program’s own conversion: its recorded assets plus one base unit, divided by its shares plus 1,000 base units of shares. With the 999 base units described under Vault assets, that starts a vault at one unit of its asset per share. Shares of a vault supplied to Arch Lend are valued at it.',
  },
  feeApr: {
    id: 'fee-apr',
    term: 'Fee APR',
    short: 'The pool’s last 24 hours of swap fees, annualized, over its reserves. A reading of one day, not a forecast.',
    long: 'A pool’s swap fees over the last 24 hours, multiplied up to a year and divided by the value of its reserves, as Arch Prime Analytics serves it. Fees are gross, before the split between liquidity providers and the protocol, and one day’s fees say little about the next.',
  },
  programTransactions: {
    id: 'program-transactions',
    term: 'Arch Prime program transactions',
    short: 'Transactions naming each program in the explorer’s last 24 hourly buckets. One calling two programs counts under both, so the rows do not add up.',
    long: 'The number of Arch transactions that named each Arch Prime program, from the Arch Explorer, over its last 24 hourly buckets: the current hour so far and the 23 before it, so between 23 and 24 hours. A transaction that calls two programs counts under both, so the rows are not parts of a total. They are a small share of all transactions on Arch, which the network figures beside them count.',
  },
  fundedWallets: {
    id: 'funded-wallets',
    term: 'Funded wallets',
    short: 'Distinct wallets currently holding positive funds in at least one Arch Prime product (Arch Lend supply, Arch Vaults shares, active CLAMM liquidity, or Arch Perps collateral).',
    long: 'Deduplicated count of wallets holding positive value right now across decoded Arch Prime products: open Arch Lend accounts with at least one asset share, Arch Vaults share-holder wallets (excluding escrow, lending liquidity vaults, and CLAMM pool vaults), CLAMM positions with net positive liquidity, and Arch Perps collateral accounts with positive balance. A wallet funded in multiple products counts once in the protocol headline and once in each product row of the breakdown.',
  },
  blockTime: {
    id: 'block-time',
    term: 'Average block time',
    short: 'Twenty-four hours divided by the number of blocks produced in them.',
    long: 'Twenty-four hours divided by the number of blocks produced in them.',
  },
  tps: {
    id: 'tps',
    term: 'Transactions per second (TPS)',
    short: 'Transactions in the last 24 hours divided by the seconds in them. The peak is the busiest minute. From the Arch Explorer.',
    long: 'Transactions per second on Arch over the last 24 hours, from the Arch Explorer. The average is the transactions in those 24 hours divided by the seconds in them. The peak is the busiest single minute of the same 24 hours, expressed per second and rounded up to a whole number by the explorer.',
  },
  ausdSupply: {
    id: 'ausd-supply',
    term: 'aUSD supply',
    short: 'aUSD in existence on Arch, from the token’s mint.',
    long: 'aUSD in existence on Arch, from the token’s mint.',
  },
  tokenAccounts: {
    id: 'token-accounts',
    term: 'Token accounts',
    short: 'Token accounts holding a balance, as the Arch Explorer counts them. A wallet can have several and a program can hold one: not a count of people.',
    long: 'The number of token accounts holding a balance of the token, as the Arch Explorer counts them. A token account belongs to an owner, which can be a wallet or a program; one wallet can have several, and the accounts that hold a market’s or a pool’s funds are counted too. It is not a count of people or of wallets.',
  },
  ausdValuation: {
    id: 'ausd-valuation',
    term: 'aUSD valuation',
    short: 'Every aUSD figure on this page counts 1 aUSD as $1.00: an assumption, not an observed price. The Arch Lend oracle’s reading is shown beside it; it tracks USDC, not aUSD.',
    long: 'This page counts 1 aUSD as $1.00 wherever it gives a USD value, because Arch Prime Analytics’ reference price for aUSD is the constant 1. That is an assumption, not an observation. The one observed reading is the Arch Lend program’s own oracle for the aUSD market, the price the program lends and liquidates against: it is shown as its average over the latest hour it has a reading for, and nothing on this page is valued at it. That oracle reads a USDC/USD feed (the symbol its account carried when read on chain on 11 November 2026), so it follows the price of USDC, not of aUSD. Neither source serves a market price for aUSD, so none is shown.',
  },
  bridgeSettings: {
    id: 'bridge-settings',
    term: 'Bridge settings',
    short: 'Read from the bridge program’s own accounts on Arch each time this page’s data is assembled, and shown with the time of that read.',
    long: 'The settings of the program that issues aUSD and aBTC (the networks it takes deposits from, redemption minimum and fee, pauses, whether a key that can mint without a deposit is set, the supply cap, the number of signers a deposit needs) are read from the program’s own accounts on Arch, through the public Arch RPC, each time this page’s data is assembled, and are shown with the time of that read. If the read fails, or an account is not laid out as expected, the settings are left out rather than quoted from an earlier read.',
  },
  ausdTransfers: {
    id: 'ausd-transfers',
    term: 'aUSD transfers',
    short: 'Transfers as the Arch Explorer records them. It misses some made inside multi-step transactions, so the true figures are somewhat higher.',
    long: 'aUSD transfers as recorded by the Arch Explorer: the number of transfers and the amount moved, all-time and for each UTC day on the chart. The explorer does not record some transfers made inside multi-step transactions, so the true figures are somewhat higher. Measured on 11 November 2026 by comparing the balances the recorded transfers add up to with the balances on chain: at least 16 transfers moving 2,138.09 aUSD were missing, beside 2,651 recorded transfers moving 163,997.77 aUSD.',
  },
} as const satisfies Record<string, Definition>

/** The e-mode pairings as read from the chain on 11 November 2026, for an
 * analytics build that does not serve them. */
const EMODE_AS_READ =
  'The table shows each market’s base weights. The program sets a higher collateral weight for two pairings (e-mode), which the table does not show. As read from the chain on 11 November 2026: primeBTC counts at 0.88 / 0.92 for an account whose only debt is aBTC (borrowing up to 70.4%, liquidation from 83.6%), and primeUSD at 1.00 / 1.00 for an account whose only debt is aUSD (up to 80.0%, liquidation from 90.9%).'

const EMODE_RULE =
  'The program sets a higher collateral weight for some pairings of collateral and debt (e-mode). It applies only while every debt in the account is in a market that grants that collateral the higher weight; where more than one does, the lowest applies.'

/** What the page says about e-mode beside the base weights. From the
 * snapshot's pairings where the analytics build serves them; the dated
 * reading where it does not. `listed`: the pairings are in a table beside the
 * text, which then does not repeat them. */
export function emodeDefinition(pairings: EmodePairing[] | null, listed = false): string {
  if (pairings === null) return EMODE_AS_READ
  const base = 'The table shows each market’s base weights.'
  if (pairings.length === 0)
    return `${base} The program can set a higher collateral weight for a pairing of collateral and debt (e-mode); none is set now.`
  if (listed) return `The first table shows each market’s base weights. ${EMODE_RULE}`
  const each = pairings.map(
    (p) =>
      `${p.collateral} counts at ${p.asset_weight_init.toFixed(2)} / ${p.asset_weight_maint.toFixed(2)} against ${p.debt} debt (borrowing up to ${fmtPct(p.max_ltv_pct)}, liquidation from ${fmtPct(p.liquidation_ltv_pct)})`,
  )
  return `${base} ${EMODE_RULE} Now: ${each.join('; ')}.`
}

/** Why the market maker's inventory is not locked value. The figure is a
 * dated reading: this page does not fetch the inventory. */
const PROPAMM_INVENTORY =
  'The PropAMM market maker’s inventory is not included, for two reasons. It is the maker’s own working inventory, not capital deposited by users. And the maker can hold primeBTC and primeUSD shares, so counting its inventory could count those vault assets twice. It was about $2,325 at 17:51 UTC on 28 December 2026, as Arch Prime Analytics last sampled it.'

/** The analytics `data_revision` from which a trade in an hour that has ended
 * is valued at that hour's closing price, and stays there. */
const CLOSED_HOURS_AT_CLOSE_REVISION = 28

const REFERENCE_PRICE =
  ' The price is a reference price, not the trade’s own, so a trade’s value here can differ slightly from the amount of aUSD actually paid or received in it, in either direction.'

/** Which hourly price values a trade, and how far the value sits from the aUSD
 * that changed hands. From `CLOSED_HOURS_AT_CLOSE_REVISION` an ended hour is
 * final, so its figures are stated as they are; an earlier build is described
 * in wording that holds whenever it valued the trade, with dated measurements. */
const hourlyPrice = (closedHoursAtClose: boolean): string =>
  closedHoursAtClose
    ? ' The hourly price is the closing price of the trade’s hour once that hour has ended, and the price so far while the hour is in progress. Before 12 November 2026 pool swaps and lending and vault events kept a price from within their hour, and valuing them at the closes restated past figures by small amounts: all pool swap volume up to 21:00 UTC on 11 November 2026 went from $24,024.40 to $24,022.69, and the largest move measured in a single lending event was 1.99%.' +
      REFERENCE_PRICE +
      ' Over those same swaps, volume was 0.6% lower than the aUSD that changed hands, and all of the difference was on sales of aBTC. On a single day it can be higher: for 27 October 2026 the chart shows $40.23 of pool volume against $39.76 of aUSD that changed hands, because two sales of aBTC are valued at Coinbase’s closing prices for their hours, which were above the pool’s price.'
    : ' The hourly price is the one Arch Prime Analytics held for the trade’s hour when it last valued the trade: the hour’s closing price if that was after the hour had ended, and the price so far in that hour if it was not. Measured at 21:17 UTC on 11 November 2026, all pool swap volume up to 21:00 UTC that day stood at $24,024.40 against $24,022.69 at the hours’ closes.' +
      REFERENCE_PRICE +
      ' In the same measurement, swap volume was 0.6% lower than the aUSD that changed hands, and all of the difference was on sales of aBTC. On a single day it can be higher: the chart then showed $40.25 of pool volume for 27 October 2026 against $39.76 of aUSD that changed hands, because two sales of aBTC were valued at Coinbase prices from within their hours, which were above the pool’s price.'

/** Why credited interest reads slightly under what the markets accrued:
 * direction, cause, bound, and a dated measurement. */
const WITHDRAWAL_ROUNDING =
  ' The figure always reads slightly under what the markets accrued. A full withdrawal pays the balance rounded down, so less than one base unit of the token stays in the market each time. The shortfall is therefore under one base unit of the token for each full withdrawal, plus one for each market. Measured through 13:20 UTC on 11 November 2026 it was about $0.014, or 0.6%, under the $2.43 accrued. The same rounding is why one day in the daily figures, 27 October 2026, comes out slightly negative.'

/** The Coinbase product behind a token's price, where the snapshot's `coinbase`
 * source has been checked against Coinbase's own hourly closes (11 November
 * 2026). The snapshot names the source but not the product. */
const COINBASE_PRODUCT: Record<string, string | undefined> = { aETH: 'ETH-USD', aHYPE: 'HYPE-USD' }

/** Definitions whose wording follows what the analytics build behind this
 * snapshot serves, so each describes the number actually on the page. */
export function liveDefinitions({ meta, overview, lend, users, perps }: Snapshot) {
  const leftOut = overview.tvl_left_out
  const leftOutUsd = leftOut.reduce((total, m) => total + (m.available_usd ?? 0), 0)
  const unreferenced = lend.markets.filter((m) => m.price?.source === 'oracle').map((m) => m.symbol)
  const alsoCoinbase = lend.markets
    .filter((m) => m.price?.source === 'coinbase' && m.symbol !== 'aBTC')
    .map((m) => m.symbol)
    .sort()
  const products = alsoCoinbase.flatMap((symbol) => COINBASE_PRODUCT[symbol] ?? [])
  const withPropAmm = overview.propamm_volume_cum_usd !== null
  const withPerps = overview.tvl_perps != null
  const withPerpsVolume = Boolean(perps?.volume_daily?.length)
  const credited = overview.lender_interest_method === 'credited'
  const closedHoursAtClose = meta.data_revision >= CLOSED_HOURS_AT_CLOSE_REVISION
  const borrowPrice = closedHoursAtClose
    ? 'the closing price of the hour it was drawn in, or the price so far while that hour is in progress'
    : 'a price from the hour it was drawn in'
  const countsPerpsTrades = users?.perps_trades_through != null
  return {
    tvl: {
      id: 'tvl',
      term: 'Total value locked (TVL)',
      short:
        `Swap pool reserves, un-borrowed Arch Lend liquidity${withPerps ? ', vault assets and collateral in Arch Perps' : ' and vault assets'}, each asset counted once. Excludes the PropAMM market maker’s own inventory` +
        (overview.tvl_method === 'protocol' ? ', and tokens with no reference price.' : '.'),
      long:
        'USD value of assets held in Arch Prime: Swap pool reserves, liquidity available to borrow in Arch Lend, ' +
        (withPerps
          ? 'assets held by vaults, and collateral in Arch Perps. Each asset is counted once: borrowed funds are not counted, and vault shares supplied to Arch Lend or held in Arch Perps count in the vault’s assets only. Perps collateral is everything the exchange’s vaults hold: traders’ deposits, the collateral its market maker posts, collected fees and the insurance fund. If something held there has no price for a time, the last full reading stands. '
          : 'and assets held by vaults. Each asset is counted once: borrowed funds are not counted, and vault shares supplied to Arch Lend count in the vault’s assets only. Collateral in Arch Perps is not included; the Perps page shows it. ') +
        (overview.tvl_method === 'protocol'
          ? 'Each day on the chart is that day’s closing balances; the last point is now, on a day still open. Not included: deposits of a token Arch Prime Analytics has no reference price for' +
            (leftOut.length > 0
              ? ` (now ${leftOut.map((m) => m.symbol).join(' and ')}, ${fmtUsd(leftOutUsd)} at the Arch Lend oracle price).`
              : ' (none now).')
          : 'On the chart, Swap and vault values are each day’s close and Arch Lend liquidity is the day’s average; the last point is now. A token with no reference price is counted at its Arch Lend oracle price.') +
        ' The 24-hour change compares the latest hourly reading with the one 24 hours before it. ' +
        PROPAMM_INVENTORY,
    },
    volume: {
      id: 'volume',
      term: withPerpsVolume ? 'Trading volume' : 'Spot trading volume',
      short:
        `USD value of ${fmtList([...(withPerpsVolume ? ['trades on Arch Perps'] : []), 'swaps in Arch Swap pools', ...(withPropAmm ? ['fills by the PropAMM market maker'] : [])])}, each trade counted once.` +
        (withPerpsVolume ? ' Perps count at full notional value, leverage included.' : ' Perps volume is not included.') +
        ' The headline is all-time; chart bars are UTC days.',
      long:
        (withPropAmm
          ? 'USD value of spot trades on Arch, from two venues shown separately: swaps in Arch Swap pools, and fills by the PropAMM market maker. The PropAMM settles some trades by having a treasury key mint the token the user receives. Each trade is counted once, at the hourly price of the token paid in, or of the token received where the one paid in has no reference price. Liquidity added to a pool or removed from it is not trading volume, and neither is the market maker moving its inventory in or out.'
          : 'USD value of swaps in Arch Swap pools, each at the hourly price of the token paid in. Liquidity added to a pool or removed from it is not trading volume. Fills by the PropAMM market maker are not included: the analytics build this page reads does not serve them yet.') +
        hourlyPrice(closedHoursAtClose) +
        (withPerpsVolume
          ? ' Trades on Arch Perps are added at their full notional value, which is larger than the margin behind them, from the perps engine’s own daily record: see Perps trading volume, daily. A day that record does not hold whole is left out of the total.'
          : ' Trades on Arch Perps are not included: the perps engine’s daily record could not be read.') +
        ' The headline figure is everything to date. The 24-hour figure covers the 24 hours up to the moment this page’s data was assembled. Bars on the chart are UTC days, so the last bar is today so far and is not comparable with a full day.',
    },
    lenderInterest: {
      id: 'lender-interest',
      term: 'Interest earned by lenders',
      short: credited
        ? 'Interest the program added to supplier balances in Arch Lend, counted on the day it was added. Credited to balances, not a payout.'
        : 'An estimate of interest accrued to suppliers in Arch Lend, through the last complete UTC day. Accrued to balances, not a payout.',
      long: credited
        ? 'Interest credited to suppliers in Arch Lend. The program adds interest to a market’s supplied balance whenever the market is used (a deposit, withdrawal, borrow or repayment). Each amount is counted on the day it was added, at that day’s closing price, so a quiet market’s interest appears on the day of its next use. Credited to supplier balances, not a payout.' +
          WITHDRAWAL_ROUNDING
        : 'Interest accrued to suppliers in Arch Lend, through the last complete UTC day. An estimate: each day is counted at its closing supply and supply rate. Through 10 November 2026 the estimate came to $2.27, against $2.35 the program had credited to suppliers by then: 3.3% low. Accrued to supplier balances, not a payout.',
    },
    borrowers: {
      id: 'accounts-in-debt',
      term: lend.loan_book ? 'Accounts in debt' : 'Borrowing accounts',
      short: lend.loan_book
        ? 'Arch Lend accounts that owe a debt now: at least one debt share in a market, the lending program’s own rule for a balance that exists. Accounts, not people: one wallet can hold several.'
        : 'Arch Lend accounts that have ever borrowed, repaid or not. Accounts, not people: one wallet can hold several.',
      long: lend.loan_book
        ? 'Arch Lend accounts that owe a debt now, and the number of wallets that own them. An account counts when its debt in some market comes to at least one debt share, the unit the lending program keeps debts in. That is the program’s own rule for a balance that exists: it treats a smaller remainder as empty, and so does this count. Arch Prime Analytics’ loan book applies the rule by dividing each debt by the value of a share when the debt was reported. There is no dollar minimum, so a debt of a cent counts. A wallet can hold several accounts. The all-time figure counts every account that has ever borrowed, including those that have since repaid. No history of the count is served, so it has no 24-hour comparison.'
        : 'Arch Lend accounts that have ever borrowed, including those that have since repaid. A wallet can hold several accounts, so this is not a count of people.',
    },
    loansIssued: {
      id: 'borrowed-to-date',
      term: 'Borrowed to date',
      short: `USD value of every borrow from Arch Lend, each at ${borrowPrice}.`,
      long: `USD value of every borrow from Arch Lend, each valued as a trade is, at the hourly price described under Trading volume: ${borrowPrice}.`,
    },
    protocolUsers: {
      id: 'protocol-users',
      term: 'Arch Prime users & DAU',
      short:
        'Distinct wallet addresses acting across Arch Prime products (Arch Swap, Arch Lend, Arch Vaults, PropAMM, bridges, Swap Router and Arch Perps), excluding what the operator does alone.' +
        (countsPerpsTrades ? '' : ' A wallet that only traded perps is not counted yet.'),
      long:
        'Unique wallet addresses observed across Arch Prime user actions: swaps, liquidity additions/removals and fee collections (excluding protocol fees), lending deposits/withdrawals/borrows/repays, vault mints/redemptions, PropAMM fills, bridge deposits and withdrawal requests, router swaps, and perps collateral deposits/withdrawals' +
        (countsPerpsTrades
          ? ' and trades. Perps trade off chain, so a wallet’s trades come from the perps engine’s own record of fills; a liquidation is not counted, and neither are the operator’s settlement batches. '
          : ' (not the operator’s settlement batches). Perps trade off chain and Arch Prime Analytics does not count those trades yet, so a wallet that trades perps counts only on a day it moved collateral, and the figures read low. ') +
        'When served by `/v1/protocol/users`, totals and DAU/WAU/MAU are deduplicated across all products so a wallet using multiple products counts once. On older analytics builds without `/v1/protocol/users`, per-program decoded totals from `/v1/programs` are shown instead and labeled accordingly.',
    },
    pricing: {
      id: 'prices',
      term: 'Prices',
      short:
        alsoCoinbase.length > 0
          ? `aUSD at a fixed $1; ${fmtList(['aBTC', ...alsoCoinbase])} at Coinbase hourly prices; vault shares at the vault’s net asset value per share.`
          : 'aUSD at a fixed $1, aBTC at the Coinbase BTC-USD hourly price, vault shares at the vault’s net asset value per share.',
      long:
        'aUSD is valued at $1. aBTC is valued at the Coinbase BTC-USD price: the running close of the current hour’s candle, which Arch Prime Analytics re-reads every few seconds and this page picks up on its next refresh, and each past hour’s close for balances in the past. ' +
        (alsoCoinbase.length > 0
          ? `${fmtList(alsoCoinbase)} ${alsoCoinbase.length > 1 ? 'are' : 'is'} valued at ` +
            (products.length === alsoCoinbase.length
              ? `the Coinbase ${fmtList(products)} price${products.length > 1 ? 's' : ''}`
              : 'Coinbase hourly prices of their own') +
            ', read the same way. '
          : '') +
        'Vault shares are valued at the vault’s net asset value per share. Trades, fees and flows are valued as described under Trading volume. ' +
        (unreferenced.length > 0
          ? `${unreferenced.join(' and ')} ${unreferenced.length > 1 ? 'have' : 'has'} no reference price in Arch Prime Analytics: in the markets table ${unreferenced.length > 1 ? 'they are' : 'it is'} valued at the Arch Lend oracle price, averaged over the current hour` +
            (overview.tvl_method === 'protocol' ? ', and left out of TVL. ' : ', and counted in TVL at that price. ')
          : '') +
        'The markets table on the Markets page shows the price each market is valued at, its source and its time. Figures on different pages can be built from readings taken a few seconds apart, so one quantity can differ slightly between pages: by a few seconds of price movement, or by one trade.',
    },
  } satisfies Record<string, Definition>
}

/** Every definition on the Methodology page, in reading order. */
export function definitionEntries(snapshot: Snapshot): Definition[] {
  const live = liveDefinitions(snapshot)
  const { lend } = snapshot
  return [
    live.tvl,
    live.volume,
    definitions.tradingFees,
    definitions.swapFees,
    live.lenderInterest,
    definitions.debt,
    definitions.utilization,
    definitions.availableLiquidity,
    definitions.netFlows,
    live.borrowers,
    ...(lend.loan_book ? [definitions.liquidationBuffer, definitions.concentration] : []),
    ...(lend.loan_book?.stress ? [definitions.stress] : []),
    definitions.withdrawal,
    live.loansIssued,
    definitions.badDebt,
    { ...definitions.riskWeights, long: `${definitions.riskWeights.long} ${emodeDefinition(lend.emode_pairings)}` },
    definitions.oracle,
    definitions.vaultAssets,
    definitions.navPerShare,
    definitions.feeApr,
    live.protocolUsers,
    definitions.fundedWallets,
    definitions.programTransactions,
    definitions.blockTime,
    definitions.tps,
    definitions.abtcSupply,
    definitions.ausdSupply,
    definitions.tokenAccounts,
    definitions.ausdValuation,
    definitions.ausdTransfers,
    definitions.bridgeSettings,
    theyaDefinitions.theyaHoldings,
    theyaDefinitions.combinedAssets,
    theyaDefinitions.theyaUsers,
    live.pricing,
    ...perpsDefinitionList,
  ]
}
