import type { Bridges, BridgeRoute, BridgeToken } from '../data/snapshot'
import { fmtMoment } from './format'

// What aUSD and aBTC are, in the words the page publishes. The page speaks for
// Arch, so how the bridge works is stated directly, not attributed. Settings
// that change (networks, fee, minimum, pauses, the treasury key, the cap) are
// read from the chain with each snapshot and listed under the time of that
// read. When the read failed the list is replaced by a line saying so:
// nothing is quoted from an earlier read.

/** A paragraph, or a lead-in with a list beneath it. */
export type AboutBlock = string | { lead: string; items: string[] }

const FINALITY_AS_OF = '28 December 2026'

/** To the last digit either token has. */
const amount = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 8 })

const oneOf = (items: string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}` : (items[0] ?? '')

/** One amount, or each distinct amount where the token's routes differ. */
const acrossRoutes = (values: number[]) => oneOf([...new Set(values)].sort((a, b) => a - b).map(amount))

const networkOf = (route: BridgeRoute) => route.network ?? `route ${route.id}`

const settings = (bridges: Bridges | null, symbol: string, token: (b: Bridges) => BridgeToken): AboutBlock =>
  bridges
    ? {
        lead: `The program’s settings for ${symbol}, read from its accounts on Arch at ${fmtMoment(bridges.read_at)}:`,
        items: tokenSettings(bridges, symbol, token(bridges)),
      }
    : 'The program’s current settings were not read from the chain at the last refresh, so they are left out rather than quoted from an earlier read.'

function tokenSettings(b: Bridges, symbol: string, token: BridgeToken): string[] {
  const minimums = token.routes.map((r) => r.min_redemption)
  const fees = token.routes.map((r) => r.redemption_fee)
  const differ = new Set(minimums).size > 1 || new Set(fees).size > 1
  const closed = (enabled: (r: BridgeRoute) => boolean, what: string) => {
    const networks = token.routes.filter((r) => !enabled(r)).map(networkOf)
    return networks.length > 0 ? [`${what} ${oneOf(networks)}`] : []
  }
  const paused = [
    ...(b.paused.minting ? ['minting'] : []),
    ...(b.paused.redemption_requests ? ['new redemption requests'] : []),
    ...(b.paused.redemption_settlement ? ['settling redemptions'] : []),
    ...closed((r) => r.deposits_enabled, 'deposits from'),
    ...closed((r) => r.redemptions_enabled, 'redemption requests to'),
  ]
  return [
    `Deposits and redemptions run over ${token.routes.length === 1 ? 'one network' : `${token.routes.length} networks`}: ${token.routes.map(networkOf).join(', ')}.`,
    token.treasury_key_set
      ? 'The key that can mint without a deposit is active.'
      : 'No key that can mint without a deposit is set.',
    `The supply cap is ${amount(token.supply_cap)} ${symbol}.`,
    `Deposits are approved by ${b.signers_required === 1 ? 'a single signer' : `${b.signers_required} signers`}.`,
    `Redemption requests must be at least ${acrossRoutes(minimums)} ${symbol}, and each is charged ${acrossRoutes(fees)} ${symbol}` +
      (differ ? ', depending on the network.' : '.'),
    paused.length > 0 ? `Paused: ${paused.join('; ')}.` : 'Nothing is paused.',
  ]
}

export function aboutAusd(bridges: Bridges | null): AboutBlock[] {
  const where = bridges ? oneOf(bridges.ausd.routes.map(networkOf)) : 'another network'
  return [
    `aUSD is a token on Arch issued by the Arch bridge program. It is minted when USDC is deposited on ${where} into a wallet held with BitGo, and redeeming it pays USDC back from that wallet.`,
    'Not all aUSD was minted against a deposit. On 15 October 2026, 28,217.92 were issued in a one-off reissue to a single wallet, and one designated key can mint aUSD without a deposit, which is how some trades with the market maker settle. The only on-chain limit on that key is the overall supply cap.',
    settings(bridges, 'aUSD', (b) => b.ausd),
    `Smaller deposits are minted before they are final on their own network. As of ${FINALITY_AS_OF}: under 10,000 USDC, after 3 confirmations on Ethereum or 1 on Base; under 100,000, after 1 on Arbitrum. Deposits of 100,000 or more, and all from Solana and HyperEVM, wait until they are final. Each redemption request is screened and paid in USDC when funds are available, and the aUSD is then burned. One admin key can pause minting and redemption.`,
    'There is no published attestation or audit of the USDC held for aUSD. aUSD does not pay yield.',
  ]
}

export function aboutAbtc(bridges: Bridges | null): AboutBlock[] {
  return [
    'aBTC is a token on Arch issued by the Arch bridge program, the same one that issues aUSD. It is minted when bitcoin is deposited into a wallet held with BitGo and the deposit has three confirmations, and redeeming it pays bitcoin back.',
    'Until 24 December 2026 aBTC was issued by an earlier BTC bridge program. The right to mint moved to the current program that day, so the earlier one can no longer mint.',
    'Not all aBTC was minted against a deposit: one designated key can mint it without one, which is how some trades with the market maker settle. The only on-chain limit on that key is the overall supply cap.',
    settings(bridges, 'aBTC', (b) => b.abtc),
    'One admin key can pause minting and redemption, for aUSD and aBTC together. There is no published attestation of the bitcoin held.',
  ]
}
