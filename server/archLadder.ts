export interface ArchLevel {
  max_lots: number
  bid: number
  ask: number
}

export interface ArchMakerQuotes {
  market: number
  lots_per_unit: number
  max_lots: number | null
  model: {
    mid: number
    buy_bps: number
    sell_bps: number
    bps_per_100k: number
    impact_k: number
  } | null
}

export interface ArchLadderMarket {
  market: number
  lots_per_unit: number
  index_price: number
  bid: number | null
  ask: number | null
  max_order_lots: number
}

// The engine's own constants (arch-prime perps/crates/engine/src/engine/v1.rs `LADDER_STEPS`,
// perps/crates/server/src/app.rs `SHOWN_USD`, the deployed `engine.price_band_ppm`). The API states none of them.
const LADDER_STEPS = [1, 5, 10, 25]
const SHOWN_USD = 1_000
const PRICE_BAND_PPM = 20_000

/**
 * The ladder `GET /v1/markets` showed as `levels`, rebuilt from `GET /v2/markets` and the maker's curve
 * (`GET /v2/maker-quotes/{market}`), as arch-prime's engine builds it: the market's own bid and ask for about
 * $1,000, then 5, 10 and 25 of that clip and the largest order, ending at the largest clip priced inside the
 * engine's band around the index. Indicative: the engine prices each fill at its own size.
 */
export function archLadder(market: ArchLadderMarket, quotes: ArchMakerQuotes | null, collateralDecimals: number): ArchLevel[] {
  if (market.bid === null || market.ask === null) return []
  const model = quotes?.model ?? null
  const lotsPerUnit = market.lots_per_unit
  if (
    quotes === null ||
    model === null ||
    quotes.market !== market.market ||
    quotes.lots_per_unit !== lotsPerUnit ||
    !(model.mid > 0) ||
    lotsPerUnit <= 0
  ) {
    return []
  }
  const shownLots = Math.max(1, Math.round((SHOWN_USD / model.mid) * lotsPerUnit))
  const top: ArchLevel = { max_lots: shownLots, bid: market.bid, ask: market.ask }
  if (model.bps_per_100k < 0 || model.impact_k < 0) return [top]

  const band = (market.index_price * PRICE_BAND_PPM) / 1_000_000
  const atomsPerUnit = 10 ** collateralDecimals
  const largest = Math.min(market.max_order_lots, quotes.max_lots ?? market.max_order_lots)
  const price = (lots: number): ArchLevel | null => {
    if (lots === shownLots) return top
    if (lots < 1 || lots > largest) return null
    const notional = (lots / lotsPerUnit) * model.mid
    const impact = (model.bps_per_100k * notional) / 100_000 + model.impact_k * Math.sqrt(notional)
    const toAtoms = (unitPrice: number) => (unitPrice * atomsPerUnit) / lotsPerUnit
    const ask = Math.ceil(toAtoms(model.mid * (1 + (model.buy_bps + impact) / 10_000)))
    const bid = Math.floor(toAtoms(model.mid * (1 - (model.sell_bps + impact) / 10_000)))
    const inBand = market.index_price > 0 && bid > 0 && bid < ask && bid >= market.index_price - band && ask <= market.index_price + band
    return inBand ? { max_lots: lots, bid, ask } : null
  }
  if (price(1) === null) return []

  const sizes = [...LADDER_STEPS.map((step) => shownLots * step).filter((lots) => lots < largest), largest]
  const levels: ArchLevel[] = []
  let last = price(1) as ArchLevel
  for (const lots of sizes) {
    const level = price(lots)
    if (level !== null) {
      const before = levels[levels.length - 1]
      // The top rung is the engine's price and the rest the curve's, read moments apart: no rung shows better.
      last = before === undefined ? level : { ...level, bid: Math.min(level.bid, before.bid), ask: Math.max(level.ask, before.ask) }
      levels.push(last)
      continue
    }
    let beyond = lots
    while (beyond - last.max_lots > 1) {
      const mid = last.max_lots + Math.floor((beyond - last.max_lots) / 2)
      const edge = price(mid)
      if (edge === null) beyond = mid
      else last = edge
    }
    const before = levels[levels.length - 1]
    if (before === undefined) levels.push(last)
    else if (before.max_lots < last.max_lots) levels.push({ ...last, bid: Math.min(last.bid, before.bid), ask: Math.max(last.ask, before.ask) })
    break
  }
  return levels
}
