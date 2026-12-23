import type { LoanBook, NavScenario, Stress } from '../../data/snapshot'
import DataTable, { type Column } from '../../components/DataTable'
import Panel from '../../components/Panel'
import SourceLine from '../../components/SourceLine'
import { definitions } from '../../lib/definitions'
import { fmtNum, fmtPct, fmtUsd, usdColumn } from '../../lib/format'

interface Props {
  book: LoanBook
  stress: Stress
  /** The loan book on the analytics API. */
  apiHref: string
}

/** The debt that could be liquidated after a loss in the vaults, with BTC
 * unmoved. The BTC test cannot show it: there the shares follow their asset. */
export default function NavStress({ book, stress, apiHref }: Props) {
  const debt = usdColumn(stress.nav_scenarios.map((s) => s.debt_usd))
  const columns: Column<NavScenario>[] = [
    { key: 'move', header: 'If', cell: (s) => `NAV per share falls ${Math.abs(s.nav_move_pct)}%` },
    { key: 'accounts', header: 'Liquidatable accounts', primary: true, cell: (s) => fmtNum(s.accounts) },
    { key: 'debt', header: 'Their debt', primary: true, cell: (s) => debt(s.debt_usd) },
    {
      key: 'share',
      header: 'Share of debt',
      primary: true,
      cell: (s) => fmtPct(book.debt_usd > 0 ? (s.debt_usd / book.debt_usd) * 100 : 0),
    },
  ]
  return (
    <Panel
      id="nav-stress"
      title="If the vaults lost value"
      subtitle="The debt in accounts that could be liquidated after a fall in the vaults’ NAV per share, with BTC unmoved. A calculation on today’s loan book, not a forecast."
      definition={definitions.navStress}
      source={
        <SourceLine
          from="Arch Prime Analytics, worked out by this dashboard"
          links={[{ label: 'Accounts in debt (API)', href: apiHref }]}
          definition={definitions.navStress}
        />
      }
    >
      <DataTable columns={columns} rows={stress.nav_scenarios} rowKey={(s) => String(s.nav_move_pct)} tableFrom="sm" />
      <div className="mt-4 max-w-3xl rounded-[14px] bg-soft px-4 py-3.5 text-[12.5px] leading-relaxed text-ink-2">
        <h4 className="subhead text-ink">What this assumes</h4>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          <li>primeBTC and primeUSD fall by the same percentage at once. aBTC and aUSD keep their prices</li>
          <li>The rest is as in the BTC test above: weights, reference prices, and nothing else changing</li>
          <li>Debt is shown at today’s prices in every row</li>
          {stress.unrated_accounts > 0 && (
            <li>
              Not rated, and in no row: {fmtNum(stress.unrated_accounts)}{' '}
              {stress.unrated_accounts === 1 ? 'account' : 'accounts'} owing {fmtUsd(stress.unrated_debt_usd)}
            </li>
          )}
        </ul>
      </div>
    </Panel>
  )
}
