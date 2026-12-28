import type { Overview, TvlComponent } from '../data/snapshot'

/** Every part of locked value, in the order the chart stacks them. */
export const tvlParts = ({ tvl_components, tvl_perps }: Overview): TvlComponent[] =>
  tvl_perps ? [...tvl_components, tvl_perps] : tvl_components
