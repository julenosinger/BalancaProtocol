# Phase 2 · Market intelligence before the event

18 December 2026 · [Audited starting point](https://github.com/julenosinger/BalancaProtocol/tree/48d1023548494fe47372a671078108a1d33215af) · [Security and test report](SECURITY.md)

This branch adds a standalone Node reader for the four existing default perp markets (HYPE, BTC, ETH and SOL). It has no connection to browser wallet state, trading, personal balances, funds or production decisions. No application file from the baseline was edited. The EL1Read status is **unverified on both networks**. No EL1Read call was made.

## Reproduce

From the repository root, with Node 24 and public HTTPS access, run

```sh
node --test *.test.cjs
node market/probe.js testnet HYPE
node market/probe.js mainnet HYPE
```

The probe reads a public market and estimates a one-unit sell against visible bids. Exit code 1 indicates an unavailable required provider or a failed call. A zero exit code only means each diagnostic source returned some usable data. Inspect issues, status and field availability. Historical normalized captures are in [testnet.json](evidence/testnet.json) and [mainnet.json](evidence/mainnet.json). They are test inputs only. Running the probe produces a new observation.

```js
const {session} = require('./market/session')
const {SCALE} = require('./market/sources')
async function inspect() {
  const reader = session()
  try {
    const snapshot = await reader.read('testnet', 'HYPE')
    return snapshot({side:'sell', size:2n*SCALE}, {slippageBps:25n})
  } finally {
    reader.cancel()
  }
}
```

The example limit is illustrative. The module has no authorized trading limits. A reader holds one active asset and environment. Its next read retires the previous one. Reinvoke the snapshot function to recheck freshness. A materialized report is a historical record only.

## Audit and architecture

All ten remote branch tips were inspected. Main was c13b7aa. The other tips were e34a466 (monitor), 3c5d663 (pairs), 7039e4e (networks), 4bb780c (trading), a484c72 (themes), 9f43525 (dashboard), b9eccb9 (initial balance), efd76b3 (capital view) and 48d1023 (hardening). The latter contained all previous tips. Its last three commits separated account reconciliation, watch mode and recorded evidence.

- engine.js and pricing.js use synthetic inventories, execution and Number arithmetic. They stay isolated. The observed order book in networks.js also converts values to Number. The new reader reuses its fixed network routing and the decimal parser from balances/common.js. It parses original strings independently, preserving financial precision.
- sources.js validates scope, metadata index, book and pinned ArbSys reads. el1Read returns a closed capability record. session.js owns cancellation, freshness, failure isolation and provider circuits. analysis.js interprets observations and returns independent estimates, comparison evidence and a blocked hedge view. probe.js provides a read-only command line entry point.
- Testnet trading uses maker escrow. No evidence establishes escrow or a watched wallet as protocol inventory. No protocol vault, canonical hedge account, target mandate, collateral model or finalized position feed was available. These fields remain null. scenario() accepts simulation inputs only. Signed position is positive for longs. Net is inventory plus signed position. Residual is net minus target. Available margin is compared only against an explicitly supplied requirement. This never authorizes an order.

## Field contract and limitations

All financial quantities use BigInt with 18 decimal places (SCALE). JSON exports decimal integer strings. This parser limit is independent of the market lot increment. No input rounding. Time is Unix milliseconds. Network IDs, sizes of arrays and timestamps use bounded integer Numbers.

| Observed field | Actual source on Testnet and Mainnet | Units and limits |
| --- | --- | --- |
| Bids and asks, sizes, book time | Hyperliquid info l2Book | Default perp USD per base, base units, provider time. Up to 20 levels per side. An empty side has no best price. |
| Asset and szDecimals | Hyperliquid info metaAndAssetCtxs | Unique listed name mapped by array index within the same response. Size step is ten to the negative szDecimals in base units. This index is never used as an EL1Read ID. |
| oraclePx and markPx | Same context | USD per base. Independent fields. No common HyperCore block or exchange timestamp in this response. |
| funding | Same context | Signed current hourly fraction. Positive means longs pay shorts. Negative reverses direction. No future payment or realized funding is inferred. |
| Network, height, block hash, time, ArbOS version | Elysium RPC and ArbSys | Elysium block only. No HyperCore proof or price. |
| HyperCore block, spot, accounts, positions, margin and collateral via EL1Read | Unverified on both chains | No verified units or mappings. No fallback to Unified Balance. |
| Protocol cost, inventory, target, margin and confirmed hedge | Unavailable | Unknown remains null. Gross perp exposure and personal equity are excluded. |

Derived mid is the floor of the mean of best quotes. Spread uses mid as denominator. Basis is signed mark minus oracle divided by oracle. Magnitudes in integer bps round away from zero, so 1 bp can denote a smaller positive move. The gap flag is diagnostic when absolute mark minus oracle exceeds the inside spread. It cannot identify which price is wrong. Caller limits apply to absolute values with strict greater-than checks. Funding limits are scaled fractions. Other limits are integer bps.

Liquidity sums visible base sizes per side. Estimated execution walks asks for buys and bids for sells. Buy amounts and VWAP round up, sell amounts round down. Impact cost and slippage measure the filled portion against the best same-side quote, rounded up. Always check remaining. These exclude fees, gas, funding, latency and market changes. Volatility is the truncated root mean square of adjacent simple returns in bps per sample, without annualization. Supply 3–256 evenly spaced, positive, matching source/asset/environment midpoints ending on the current book. History is caller supplied and diagnostic. Missing observations produce no volatility.

Only the same field, venue, environment, asset, units and fresh source timestamp from distinct providers can be compared. Conflicts retain both records and exact signed difference. RPC anchors have different semantics from market prices. REST context lacks a source timestamp. Synthetic pool prices are excluded. Cross-provider results therefore remain uncomparable in the live captures. Matching fields alone would not certify trust.

## Real observations

| HYPE on 18 Dec 2026 | Testnet | Mainnet |
| --- | ---: | ---: |
| Chain | 99801 | 99901 |
| Elysium block | 36931548 | 27344839 |
| Elysium timestamp ms | 1797621496000 | 1797621411000 |
| ArbOS version | 116 | 116 |
| REST book timestamp ms | 1797621495657 | 1797621410857 |
| Best bid / ask | 61.208 / 65.317 | 65.588 / 65.589 |
| REST oracle / mark | 111.997 / 63.2554 | 65.590 / 65.589 |
| REST funding | 0 | 0.0000125 |
| Diagnostic | Gap exceeds spread | API only |

Each column is a separate sample. Block hashes, request and receipt times, levels, reasons and outputs are in the linked JSON. The sole precompile actually queried was ArbSys at 0x0000000000000000000000000000000000000064. Recheck chain via eth_chainId, then use eth_getBlockByNumber and eth_call at the selected hex block tag. Read arbBlockNumber() (0xa3b1b31d), arbChainID() (0xd127f54a) and arbOSVersion() (0x051038f2) as individual 32-byte unsigned words. Verify the returned height and chain, then repeat the block lookup and compare hashes. An archive endpoint may be needed. REST latest snapshots are not historical attestations.

## Competition boundary

The [FAQ](https://taikai.network/en/kinetiq/hackathons/ElysiumPrecompilesHackathon/faqs), [rules](https://taikai.network/en/kinetiq/hackathons/ElysiumPrecompilesHackathon/rules), [overview](https://taikai.network/en/kinetiq/hackathons/ElysiumPrecompilesHackathon/overview) and [builder guide](https://storage.googleapis.com/taikai-storage/others/87e27e20-f955-11f1-b8a5-e33cb9dba678hackathon.md) allow existing projects with disclosure. Treat everything in this branch as pre-event work. Judged development starts 21 January 2027 at 05:00 UTC. Submit by 5 February at 04:59 UTC. Preserve the last pre-event SHA and link only actual build-window changes as competing work.

The PropAMM is an example project. At least one [sponsor bounty](https://taikai.network/en/kinetiq/hackathons/ElysiumPrecompilesHackathon/bounties) must also be addressed. Recheck current briefs. CoinGecko is a candidate if its data actually changes a decision. No sponsor integration is claimed here.

For the build window, confirm each network independently, then demonstrate a bounded advisory hedge size under normal and thin depth with actual EL1Read input. Record the deployment, example transaction, exact block and return bytes, failure cases and resulting change to the decision. Show the separate sponsor contribution. An example transaction, reviewer access and a short demo are still outstanding. These diagnostics alone do not satisfy the main track.

## Primary technical references

- Kinetiq [network configuration](https://elysium.kinetiq.xyz/docs/connecting-to-elysium), [addresses](https://elysium.kinetiq.xyz/docs/contract-addresses), [market data](https://elysium.kinetiq.xyz/docs/hypercore-market-data), [EL1Read link](https://elysium.kinetiq.xyz/docs/el1read) and [trading architecture](https://elysium.kinetiq.xyz/docs/trading-on-hypercore-from-elysium).
- Hyperliquid [info endpoint](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint), [perpetual contexts](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals) and [funding](https://hyperliquid.gitbook.io/hyperliquid-docs/trading/funding).
