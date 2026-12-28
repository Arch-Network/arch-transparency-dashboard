import type { BridgeRoute, Bridges, BridgeToken } from '../src/data/snapshot.js'
import { readAccounts, readProgramAccounts, type ChainAccount } from './archRpc.js'
import type { Config } from './config.js'

// The settings of the bridge program that issues aUSD and aBTC, decoded from
// its own accounts on Arch. They change without notice, so the page reads
// them rather than quoting them, and it reads whichever routes the program
// has rather than a list of them kept here: routes open and close, and a list
// would go on describing the ones it was written with.
//
// Every account is checked before it is believed: its owner, its type tag,
// and the mint it says it is for. A layout this file does not know fails the
// read, and the page says the settings were not read.

/** Issues aUSD, and aBTC since 24 December 2026, when the right to mint it
 * moved here from the BTC bridge program that issued it until then. */
const PROGRAM = 'd14535a471647c7246c9ff0d79097ebef3f914b9dce2bf6cee428893b2b5c98b'

/** The accounts read by address. Each is the program's derived address for
 * the seeds named. */
const ACCOUNTS = [
  /** `config`. */
  '1f4cd897337ebfde47acd149cb997e1bf7ca60c5962a8676081abd5df0e70c3d',
  /** `asset` + the aUSD mint. */
  '49e4c5ddfe12b7c2278969a02cf05b85e7cf04f05674f2fdea0c8d5f00514331',
  /** `asset` + the aBTC mint. */
  '8a299d1b80da7c2c90530f6c182a99f5341f9f5786dc66103eee50c72d221da8',
]

const ROUTE_BYTES = 90

/** Where each route takes deposits from. The program holds a hash of the
 * source asset and not its name, so a route added since is shown by number. */
const NETWORKS: Record<number, string | undefined> = {
  1: 'Ethereum',
  2: 'Base',
  19: 'Solana',
  20: 'Arbitrum',
  22: 'Bitcoin',
  23: 'HyperEVM',
}

export interface BridgeAccounts {
  config: ChainAccount | null
  ausd: ChainAccount | null
  abtc: ChainAccount | null
  /** Every account of a route's size, other tokens' routes among them. */
  routes: ChainAccount[]
}

export async function fetchBridges(rpcUrl: string, cfg: Config, now: Date): Promise<Bridges> {
  const [[config, ausd, abtc], routes] = await Promise.all([
    readAccounts(rpcUrl, ACCOUNTS),
    readProgramAccounts(rpcUrl, PROGRAM, ROUTE_BYTES),
  ])
  return decodeBridges({ config, ausd, abtc, routes }, cfg, now)
}

export function decodeBridges(accounts: BridgeAccounts, cfg: Config, now: Date): Bridges {
  const token = (asset: ChainAccount | null, mint: string): BridgeToken => {
    const { decimals, supply_cap_atoms, treasury_key_set } = tokenSettings(owned(asset), mint)
    const unit = 10 ** decimals
    const routes = accounts.routes.flatMap((route) => routeOf(owned(route), mint, unit) ?? []).sort((a, b) => a.id - b.id)
    if (routes.length === 0) throw new Error(`bridge: no route for ${mint}`)
    return { supply_cap: supply_cap_atoms / unit, treasury_key_set, routes }
  }
  return {
    read_at: now.toISOString(),
    program: PROGRAM,
    ...bridgeConfig(owned(accounts.config)),
    ausd: token(accounts.ausd, cfg.ausdMint),
    abtc: token(accounts.abtc, cfg.abtcMint),
  }
}

/** The account's data, once it is known to exist and belong to the program. */
function owned(account: ChainAccount | null | undefined): Reader {
  if (!account) throw new Error('bridge: an account that must exist was not found')
  if (account.owner !== PROGRAM) throw new Error(`bridge: account owned by ${account.owner}, not ${PROGRAM}`)
  return new Reader(account.data)
}

/** Reads fixed-width little-endian fields in order. Reading past the end throws. */
class Reader {
  private at = 0
  constructor(private readonly data: Buffer) {}
  u8 = (): number => this.data.readUInt8(this.step(1))
  u32 = (): number => this.data.readUInt32LE(this.step(4))
  /** Amounts here are far below 2^53 base units, so a number holds them exactly. */
  u64 = (): number => Number(this.data.readBigUInt64LE(this.step(8)))
  bool = (): boolean => this.u8() !== 0
  key = (): string => this.data.subarray(this.step(32), this.at).toString('hex')
  skip = (bytes: number): void => void this.step(bytes)
  private step(bytes: number): number {
    const start = this.at
    this.at += bytes
    return start
  }
}

function expect(what: string, actual: unknown, expected: unknown): void {
  if (actual !== expected) throw new Error(`bridge: ${what} is ${String(actual)}, expected ${String(expected)}`)
}

const KEY = 32
const ATTESTERS = 8 * 20
const ROUTE_TAG = 10

/** `Config`, tag 7. Its pauses hold for every token the program issues. */
function bridgeConfig(r: Reader): Pick<Bridges, 'signers_required' | 'paused'> {
  expect('config tag', r.u8(), 7)
  r.skip(1 + KEY) // bump, admin
  if (r.bool()) r.skip(KEY) // pending admin, where one is set
  r.skip(KEY + KEY) // pause authority, bridge authority
  const signers_required = r.u8()
  r.skip(1 + ATTESTERS) // signer count, signer registry
  const flags = r.u8()
  expect('pause flags beyond the three known', flags >> 3, 0)
  const set = (bit: number) => (flags & bit) !== 0
  return {
    signers_required,
    paused: { minting: set(1), redemption_requests: set(2), redemption_settlement: set(4) },
  }
}

/** `AssetConfig`, tag 11: what the program holds for one token. */
function tokenSettings(r: Reader, mint: string): { decimals: number; supply_cap_atoms: number; treasury_key_set: boolean } {
  expect('asset tag', r.u8(), 11)
  r.skip(1) // bump
  expect('asset mint', r.key(), mint)
  const decimals = r.u8()
  r.skip(1) // mint authority bump
  return { decimals, supply_cap_atoms: r.u64(), treasury_key_set: r.bool() }
}

/** `RouteConfig`, tag 10; null for an account that is not one, or is another
 * token's. */
function routeOf(r: Reader, mint: string, unit: number): BridgeRoute | null {
  if (r.u8() !== ROUTE_TAG) return null
  r.skip(1) // bump
  const id = r.u32()
  if (r.key() !== mint) return null
  r.skip(KEY + 1 + 1) // source asset, source decimals, destination length
  return {
    id,
    network: NETWORKS[id] ?? null,
    min_redemption: r.u64() / unit,
    redemption_fee: r.u64() / unit,
    deposits_enabled: r.bool(),
    redemptions_enabled: r.bool(),
  }
}
