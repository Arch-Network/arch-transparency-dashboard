// Protocol-wide user activity and funded-wallet ("wallets with money in them")
// contract, assembled server-side from `GET /v1/protocol/users` (or falling
// back to `GET /v1/programs` on analytics builds that predate `/v1/protocol/users`).

export interface ProtocolUserSummary {
  total_users: number
  dau: number
  dau_previous: number
  dau_change_pct: number | null
  wau: number
  wau_previous: number
  mau: number
  mau_previous: number
  new_users_24h: number | null
  new_users_7d: number | null
  new_users_30d: number | null
  returning_users_24h: number | null
  /** Deduplicated wallets currently holding positive funds in any decoded Arch
   * Prime product. Null when built from the `/v1/programs` fallback. */
  funded_wallets: number | null
  /** `funded_wallets / total_users * 100`, or null when unavailable. */
  funded_share_pct: number | null
}

export interface FundedByProduct {
  lend_suppliers: number
  lend_borrowers: number
  vault_holders: number
  clamm_lps: number
  perps_accounts: number
}

export interface ProductUsers {
  id: string
  label: string
  total_users: number
  dau: number
  dau_previous: number
  wau: number
  mau: number
}

export interface UsersDaily {
  date: string
  active: number
  new_users: number
  cumulative: number
}

export interface ProtocolUsers {
  /** `protocol`: deduplicated protocol-wide counts from `/v1/protocol/users`.
   * `programs_fallback`: per-program counts from `/v1/programs` while the
   * analytics deployment does not yet serve `/v1/protocol/users`. */
  method: 'protocol' | 'programs_fallback'
  as_of: string
  /** When analytics last read the perps engine's fills to the newest one. Null
   * while it does not read them: a wallet that only trades perps may then be
   * missing from every count. */
  perps_trades_through: string | null
  summary: ProtocolUserSummary
  funded_by_product: FundedByProduct | null
  by_product: ProductUsers[]
  daily: UsersDaily[]
}
