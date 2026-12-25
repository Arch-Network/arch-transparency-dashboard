import type { Network, ProgramId } from '../src/data/snapshot.js'

// One deployment serves one network, as the analytics service does. Defaults
// are mainnet-v2; every value can be overridden from the environment.

export interface Config {
  network: Network
  analyticsBaseUrl: string
  explorerBaseUrl: string
  /** Optional. The explorer answers without one but rate-limits harder. */
  explorerApiKey: string | undefined
  /** Where the explorer's pages live, for links. Its pages open on mainnet;
   * how a page address selects another network is not verified, so there is
   * none elsewhere. */
  explorerSiteUrl: string | null
  /** The Arch RPC the bridges' accounts are read through. Their addresses are
   * mainnet's, so there is none elsewhere. */
  archRpcUrl: string | null
  /** Base URL of the Arch Perps engine HTTP API (`perps/crates/server`).
   * Public, no API key required. Set `PERPS_BASE_URL=""` to disable. */
  perpsBaseUrl: string | null
  /** Base URL serving `/v1/prime-transparency` (Theya BTC roster & combined
   * assets). Defaults to `analyticsBaseUrl` on mainnet, null on testnet. */
  theyaApiBaseUrl: string | null
  /** Optional Bearer token when `PRIME_TRANSPARENCY_API_BASE` points to an
   * authenticated proxy. Never sent to the public analytics API unless set. */
  theyaApiToken: string | undefined
  /** Count what perps accounts hold in locked value, on every day of the
   * history. Off, the published total is what it was before Arch Lend supplies
   * moved into those accounts; turn it on just before the first one moves. */
  tvlCountsPerps: boolean
  abtcMint: string
  ausdMint: string
  /** The Arch Prime programs, by address (hex): the ids the analytics
   * service is deployed with. */
  programs: Record<ProgramId, string>
  /** Start of history for all-time series. Analytics serves at most 1500 daily buckets. */
  historyStart: string
  refreshSeconds: number
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const network: Network = env.ARCH_NETWORK === 'testnet' ? 'testnet' : 'mainnet'
  const defaultAnalyticsUrl =
    network === 'testnet' ? 'https://analytics.dev.arch.network' : 'https://analytics.arch.network'
  const analyticsBaseUrl = (env.ANALYTICS_BASE_URL ?? defaultAnalyticsUrl).replace(/\/+$/, '')
  const defaultPerpsUrl = network === 'testnet' ? 'https://perps.arch.network/testnet' : 'https://perps.arch.network'
  const perpsBaseUrl =
    env.PERPS_BASE_URL === undefined
      ? defaultPerpsUrl
      : env.PERPS_BASE_URL.trim().replace(/\/+$/, '') || null
  const rawTheyaBase = env.PRIME_TRANSPARENCY_API_BASE?.trim()
  const theyaDisabled = rawTheyaBase !== undefined && /^(off|none|false)$/i.test(rawTheyaBase)
  const theyaApiBaseUrl = theyaDisabled
    ? null
    : rawTheyaBase
      ? rawTheyaBase.replace(/\/+$/, '')
      : network === 'mainnet'
        ? analyticsBaseUrl
        : null
  // A misspelt setting would leave supplies that moved out of the total.
  const tvlCountsPerps = env.TVL_COUNTS_PERPS?.trim().toLowerCase() || 'false'
  if (!/^(true|false)$/.test(tvlCountsPerps)) {
    throw new Error(`TVL_COUNTS_PERPS must be true or false, not ${tvlCountsPerps}`)
  }
  return {
    network,
    analyticsBaseUrl,
    explorerBaseUrl: env.EXPLORER_BASE_URL ?? `https://explorer.arch.network/api/v1/${network}`,
    explorerApiKey: env.EXPLORER_API_KEY || undefined,
    explorerSiteUrl: network === 'mainnet' ? 'https://explorer.arch.network' : null,
    archRpcUrl: network === 'mainnet' ? (env.ARCH_RPC_URL ?? 'https://rpc.mainnet.arch.network') : null,
    perpsBaseUrl,
    theyaApiBaseUrl,
    theyaApiToken: env.THEYA_API_TOKEN || undefined,
    tvlCountsPerps: tvlCountsPerps === 'true',
    abtcMint: env.ABTC_MINT ?? '5b29d2ff08829791698237a6d056ec9fab29187072819b7bf7a43e431f027f18',
    ausdMint: env.AUSD_MINT ?? 'b8586267326264db356ca4c92b61dee74b4510cb95488897191d18520b3b18a4',
    programs: {
      swap: env.CLAMM_PROGRAM_ID ?? '948fc4f4794c9fff7d249114f90176178c483f219b9f42a5d42ab3eb21d23b05',
      lend: env.ARCH_LEND_PROGRAM_ID ?? '907f70a9435dd47bb9f351905e1988962f8d6fe3629f9159a205a41e61be7c38',
      vaults: env.VAULTS_PROGRAM_ID ?? 'a1bf14cb9e197c446e0b10a9a732524f89dd2b13bd4c3dbd6b5ddcda242178e5',
      propamm: env.PROPAMM_PROGRAM_ID ?? '4022dec7e57f757682712b45ddf13a8f324710f4637cefc0ebacc6343caab24c',
      perps:
        env.PERPS_PROGRAM_ID ??
        (network === 'testnet'
          ? 'ecf71b9295529af65c2b14f4820ab174c3812a49bbeda782f1ccecd5e2a13c9f'
          : 'e1779558aed6d7b386f2eec68d985042a058c8cbd7660081ed98f34d2c00e266'),
    },
    historyStart: env.HISTORY_START ?? '2026-10-15T00:00:00Z',
    refreshSeconds: 60,
  }
}
