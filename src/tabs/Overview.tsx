import type { Snapshot } from '../data/snapshot'
import PageHeader from '../components/PageHeader'
import Activity from './overview/Activity'
import Capital from './overview/Capital'
import MarketBreakdown from './overview/MarketBreakdown'
import Network from './overview/Network'
import Products from './overview/Products'
import RiskSnapshot from './overview/RiskSnapshot'
import Summary from './overview/Summary'
import TheyaHoldings from './overview/TheyaHoldings'
import UsersAndWallets from './overview/UsersAndWallets'
import Verification from './overview/Verification'

/**
 * Overview, in the order a reader needs it:
 * 1) Four KPI cards (perps included) and a strip of supporting figures
 * 2) TVL over time | daily volume on every venue
 * 3) One row per product, perps first
 * 4) Users & funded wallets
 * 5) Swap fees | lender interest, then lending by asset | available liquidity, and lending risk
 * 6) The Arch chain, then Theya's Bitcoin, which is not part of TVL
 * 7) Where to check every figure
 */
export default function Overview({ data }: { data: Snapshot }) {
  return (
    <div className="space-y-4">
      <PageHeader
        title="Overview"
        subtitle="Value locked, perpetuals, spot trading and lending on Arch Prime, read from the chain and the perps engine."
      />
      <Summary data={data} />
      <Capital data={data} />
      <Products data={data} />
      <UsersAndWallets data={data} />
      <Activity data={data} />
      <MarketBreakdown data={data} />
      <RiskSnapshot data={data} />
      <Network data={data} />
      <TheyaHoldings data={data} />
      <Verification data={data} />
    </div>
  )
}
