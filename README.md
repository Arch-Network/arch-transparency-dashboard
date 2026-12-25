# Arch Prime transparency dashboard

A public page of live figures for Arch Prime on the Arch network: value locked,
trading, lending and its risks, and the aUSD and aBTC tokens. Every number is
read from the chain through one of the sources below; nothing on the page is
invented or assumed without saying so.

## What it shows

| Page | Address | Contents |
|---|---|---|
| Overview | `#overview` | TVL and its parts, volume, swap fees, lender interest, each product, chain activity, and where to check every figure |
| Markets | `#markets` | Arch Lend markets with rates and rate models, swap pools, vaults |
| Perps | `#perps` | Perpetual futures: open interest, 24 h and daily volume, funding rates, maker equity & margin backing, on-chain exchange vault collateral, and every live market |
| Risk | `#risk` | Debt, loan health, a BTC price stress test, borrower concentration, liquidity by market, risk parameters, the record to date, and what aBTC is |
| ArchUSD | `#archusd` | aUSD supply, what aUSD is and who can create it, how it is valued, transfers, its lending market |
| Methodology | `#methodology` | The definition of every figure |

A panel can be linked to directly (`#risk/stress`), and the date range is kept
in the address (`#overview?range=7D`). The ArchUSD page is on by default; build
with `VITE_FEATURE_ARCHUSD=false` to hide it.

## Where the data comes from

| Source | What it provides |
|---|---|
| Arch Prime Analytics API | Protocol figures: TVL, volume, fees, interest, markets, the loan book, pools, vaults |
| Arch Perps Engine API | Perpetuals figures: open interest, 24 h and daily volume, funding rates & history, maker backing, insurance fund, fees, and live market quotes |
| Arch Explorer API | Chain activity, token supply and holders, aUSD transfers |
| Arch RPC | The aUSD/BTC bridge settings and the on-chain perps `Exchange` account (vault collateral, settlement seq, escape-hatch delay, pause state) |

The page shows how old each source's data is, links each panel to the place its
figures can be read first-hand, and offers the daily series as CSV.

## How the snapshot function works

The browser reads one document, `/api/snapshot`, and nothing else.

- `api/snapshot.ts` is a Vercel function. Its response is cached at the CDN for
  60 seconds and served stale while it revalidates, so the sources see about
  one round of requests a minute however many people have the page open.
- `server/buildSnapshot.ts` fetches the three sources. Analytics is required:
  if it fails, the function answers 502 and the page keeps its last figures,
  marked stale. The explorer and the Arch RPC are not: if either fails, the
  snapshot is served without that section and `meta.degraded` names the gap.
- `server/assemble.ts` and the files beside it turn the raw answers into the
  snapshot. They do no I/O, so every derived figure can be checked against
  fixed inputs.
- `src/data/snapshot.ts` is the contract between the function and the page.

The analytics API admits few queries at once and is shared with the Arch Prime
apps, so the function limits itself to two at a time (`server/http.ts`). The
bridge settings are one batched request (`server/archRpc.ts`).

The function runs against either state of the analytics API: where an older
build does not serve a figure, the snapshot carries null or the method used,
and the page labels what it shows.

## Configuration

Defaults are mainnet and need no setup. Each can be overridden from the
environment (`server/config.ts`):

| Variable | Default |
|---|---|
| `ARCH_NETWORK` | `mainnet` (`testnet` is the alternative) |
| `ANALYTICS_BASE_URL` | `https://analytics.arch.network` (`https://analytics.dev.arch.network` on testnet) |
| `EXPLORER_BASE_URL` | `https://explorer.arch.network/api/v1/<network>` |
| `EXPLORER_API_KEY` | none; the explorer rate-limits harder without one |
| `ARCH_RPC_URL` | `https://rpc.mainnet.arch.network` (mainnet only) |
| `PERPS_BASE_URL` | `https://perps.arch.network` (`https://perps.arch.network/testnet` on testnet; set empty to disable) |
| `ABTC_MINT`, `AUSD_MINT`, `CLAMM_PROGRAM_ID`, `ARCH_LEND_PROGRAM_ID`, `VAULTS_PROGRAM_ID`, `PROPAMM_PROGRAM_ID`, `PERPS_PROGRAM_ID` | the mainnet addresses |
| `HISTORY_START` | `2026-10-15T00:00:00Z` |
| `TVL_COUNTS_PERPS` | off; `true` counts perps collateral in TVL (below) |

**Counting perps in TVL.** TVL has left out what Arch Perps accounts hold. When
Arch Lend supplies move into those accounts, lending falls by what they gain, so
set `TVL_COUNTS_PERPS=true` just before the first supply moves. It adds
analytics' `perps_collateral_usd` to every day of the history and to both ends
of the 24-hour change, so the move itself changes nothing. The published total
and its history rise once, by what the accounts already hold, and the TVL
definition says so.

It needs an analytics build that serves the column. Where the latest day has no
figure, the page says so and `meta.degraded` names `perps_tvl`: check it is not
there before the first supply moves. TVL is then held at its last complete
reading, or leaves perps out if analytics serves no day of it. A value other
than `true` or `false` stops the server from starting.

## Build and check

```bash
npm install
npm run dev      # local server; serves /api/snapshot from the same handler, reading live data
npm run check    # the snapshot's figures against a fixture, worked out by hand
npm run build    # strict type check, then the production build in dist/
npm run preview  # serve the production build
```

`npm run check` runs `scripts/check-snapshot.ts` with no network: it feeds the
fixture in `scripts/fixtures/` through the same code the function runs and
compares every derived figure with a value worked out by hand, for the current
analytics build, an older one, and each source failing. The fixture is test
data. Nothing the page or the function loads imports it, so it is in neither
the browser bundle nor the deployed function.

## Deploy (AWS ECS)

The container (`Dockerfile`) builds the Vite bundle into `dist/` and compiles
`server/start.ts` into `dist-server/`, serving static assets, `/healthz`, and
`/api/snapshot` on port `8080` behind AWS ECS Express Gateway Service +
CloudFront (`arch-infrastructure/terraform/35_transparency_dashboard`).

```bash
npm run check && npm run build && npm run build:server
npm start
```

Deploys run via `.github/workflows/deploy-aws.yml` using GitHub OIDC:
- `dev` (`transparency.dev.arch.network`): deploys automatically on `main` after CI passes.
- `prod` (`transparency.arch.network`): deployed manually from `main` via `workflow_dispatch` (`stage=prod`).

## Layout

```
api/snapshot.ts      the function
server/              fetching the sources and assembling the snapshot
src/data/snapshot.ts the snapshot contract
src/tabs/            one file per page, with its panels in a folder beside it
src/components/      shared panels, tables, charts
src/lib/             definitions, formatting, links, routing
scripts/             the fixture check
```
