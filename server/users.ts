import type { ProductUsers, ProtocolUsers } from '../src/data/users.js'
import type { RawProgramsResponse, RawProtocolUsers } from './analytics.js'
import { dayOf } from './series.js'

function pctChange(current: number, previous: number): number | null {
  if (previous <= 0) return null
  return ((current - previous) / previous) * 100
}

/** Pure projection from `GET /v1/protocol/users` (or fallback `GET /v1/programs`)
 * into the dashboard's `ProtocolUsers` contract. */
export function buildUsers(
  rawUsers: RawProtocolUsers | null | undefined,
  rawPrograms: RawProgramsResponse | null | undefined,
  now: Date,
): ProtocolUsers | null {
  if (rawUsers) {
    const s = rawUsers.summary
    return {
      method: 'protocol',
      as_of: rawUsers.as_of || now.toISOString(),
      perps_trades_through: rawUsers.perps_trades_through ?? null,
      summary: {
        total_users: s.total_users,
        dau: s.dau,
        dau_previous: s.dau_previous,
        dau_change_pct: pctChange(s.dau, s.dau_previous),
        wau: s.wau,
        wau_previous: s.wau_previous,
        mau: s.mau,
        mau_previous: s.mau_previous,
        new_users_24h: s.new_users_24h,
        new_users_7d: s.new_users_7d,
        new_users_30d: s.new_users_30d,
        returning_users_24h: s.returning_users_24h,
        funded_wallets: s.funded_wallets,
        funded_share_pct: s.total_users > 0 ? (s.funded_wallets / s.total_users) * 100 : null,
      },
      funded_by_product: { ...rawUsers.funded_by_product },
      by_product: rawUsers.by_product.map((p) => ({
        id: p.id,
        label: p.label,
        total_users: p.total_users,
        dau: p.dau,
        dau_previous: p.dau_previous,
        wau: p.wau,
        mau: p.mau,
      })),
      daily: rawUsers.daily.map((d) => ({
        date: dayOf(d.t),
        active: d.active,
        new_users: d.new,
        cumulative: d.cumulative,
      })),
    }
  }

  // Fallback for analytics deployments that serve `/v1/programs` but do not yet
  // serve `/v1/protocol/users`: surface decoded per-program user activity with
  // an explicit method tag so the UI notes cross-program overlap is not yet
  // deduplicated.
  if (!rawPrograms || !Array.isArray(rawPrograms.programs)) return null
  const decoded = rawPrograms.programs.filter(
    (p) => p.decoders.length > 0 && p.users && p.users.source === 'decoded' && p.users.total !== null,
  )
  if (decoded.length === 0) return null

  const byProduct: ProductUsers[] = decoded
    .map((p) => ({
      id: p.program_id,
      label: p.name,
      total_users: p.users?.total ?? 0,
      dau: p.users?.['24h']?.value ?? 0,
      dau_previous: p.users?.['24h']?.previous ?? 0,
      wau: p.users?.['7d']?.value ?? 0,
      mau: p.users?.['30d']?.value ?? 0,
    }))
    .sort((a, b) => b.total_users - a.total_users || a.label.localeCompare(b.label))

  const dau = byProduct.reduce((acc, p) => acc + p.dau, 0)
  const dauPrevious = byProduct.reduce((acc, p) => acc + p.dau_previous, 0)
  const wau = byProduct.reduce((acc, p) => acc + p.wau, 0)
  const mau = byProduct.reduce((acc, p) => acc + p.mau, 0)
  const totalUsers = byProduct.reduce((acc, p) => acc + p.total_users, 0)

  return {
    method: 'programs_fallback',
    as_of: rawPrograms.as_of || now.toISOString(),
    perps_trades_through: null,
    summary: {
      total_users: totalUsers,
      dau,
      dau_previous: dauPrevious,
      dau_change_pct: pctChange(dau, dauPrevious),
      wau,
      wau_previous: 0,
      mau,
      mau_previous: 0,
      new_users_24h: null,
      new_users_7d: null,
      new_users_30d: null,
      returning_users_24h: null,
      funded_wallets: null,
      funded_share_pct: null,
    },
    funded_by_product: null,
    by_product: byProduct,
    daily: [],
  }
}
