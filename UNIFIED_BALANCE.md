# Unified Balance · pre-event implementation record

Reviewed 18 December 2026. [Isolated preview](https://balanca-unified-preview.julenosinger.workers.dev/). Open Testnet or Mainnet, choose Unified Balance, connect a browser wallet on the matching Elysium network and press Refresh balances. No signatures are requested. A refresh shares the public account with the four services. There are no embedded API keys or write capabilities in this view.

## Repository audit

The remote had eight branches on a single ancestry path. No branch needed merging. The isolated branch feature/unified-capital-view starts from the last row.

| Original branch | Audited head | Existing scope |
| --- | --- | --- |
| main | c13b7aa | Standalone pre-event scope |
| feature/phase-1-foundation | e34a466 | Model, pricing, stress and testnet monitor |
| feature/multi-pair | 3c5d663 | Separate pair runs |
| feature/elysium-environments | 7039e4e | Environment isolation |
| feature/theme-switcher | a484c72 | Dark, Light and System |
| feature/testnet-trading | 4bb780c | Fixed-pair testnet trading and read recovery |
| feature/strategy-dashboard | 9f43525 | Strategy overview and wallet session |
| feature/unified-balance | b9eccb9 | Initial Gateway, wallet and perp reads, tab, tests |

The initial tab already had explicit refresh, independent reads, BigInt conversion, network configuration and cancellation. Its expiration started after the slowest request, token code and symbols were unchecked, Gateway identity fields were optional and no position breakdown or deposit allocation was shown.

All of this work, including the two changes below, predates the official build window. Preserve this ancestry and separately identify new in-window commits, transaction, deployment, decision and demonstration evidence. The [event guide](https://storage.googleapis.com/taikai-storage/others/87e27e20-f955-11f1-b8a5-e33cb9dba678hackathon.md) lists 21 January 2027 05:00 UTC as the start. Gateway is a capital visibility feature. It cannot establish the required precompile decision or a sponsor integration by itself.

- f58321a adds independent balance modules, exact reconciliation, lifecycle and tests.
- bca5052 connects the dashboard, verified identity, adapters and browser checks.

## Design and trust boundaries

| Files | Responsibility |
| --- | --- |
| balances/common.js, balances/engine.js | Immutable environments, bounded public POSTs, precision, cancellation and snapshot lifecycle |
| balances/evm.js, balances/elysium.js, balances/hyperevm.js | Verify RPC chain, head time and number, code, expected symbol and decimals. Read native gas and token balances at that height. Batch IDs must match even when returned out of order. |
| balances/gateway.js, balances/reconciliation.js | USDC by depositor and domain, complete coverage and integer tenths for display percentages |
| balances/hypercore.js | Default DEX clearinghouseState. Negative equity is allowed. Signed position sizes determine long or short. Gross position value is risk exposure. |
| balances/routes.js | Descriptive graph and explicitly disabled write capabilities |
| unified-balance.js, balances/view.css, index.html, strategy.css, monitor.js | Presentation, global wallet, network lifecycle and tab navigation |
| balances.test.cjs, unified-balance.test.cjs, unified.browser.py | Unit tests, fixture integration, UI behavior and optional live checks |

The strategy dashboard remains a separate model. A personal HyperCore position is not evidence of a protocol hedge. No pool, test fixture, spot inventory on HyperCore, subaccount, other DEX or vault balance is added to the wallet. HyperCore numbers describe only what the default perpetual account API reports, including any limitations of shared collateral accounting. Unknown position formats or inconsistent exposures are withheld. The API does not attest ownership independently.

Gateway uses POST /v1/balances at gateway-api.circle.com or gateway-api-testnet.circle.com. The view requests 12 EVM USDC domains (0, 1, 2, 3, 6, 7, 10, 13, 14, 16, 19 and 26). The connected EVM address does not identify a Solana depositor. Missing domains suppress the total and distribution. A missing pendingBatch suppresses its aggregate. The reported pendingBatch is a separate field and is not a comprehensive list of pending bridge transfers. It is neither added to nor subtracted from the returned balance. Confirmation means reported by the Gateway balance API, not independently finalized by this app. Gateway has no source timestamp in the observed response, so its lifetime is bounded from request start. No balance is summed across providers.

Exact contract addresses and RPC URLs are pinned in [common.js](balances/common.js). Validation used direct RPC reads of chain ID, bytecode, symbol and decimals on each network. HyperEVM chain IDs 998 and 999 are distinct from Gateway domain 19. Elysium IDs are 99801 and 99901. HYPE and WHYPE use 18 places, USDC uses six. Code presence and metadata cannot prove proxy implementation integrity. Read providers are trusted and not cross-validated with a quorum. The API sources are independent snapshots, not a single atomic cross-chain block. Failure of a wallet's token validation suppresses that wallet card. The original trading contract and the other adapters are unchanged by a failed read.

Future use of EL1Read and ElysiumCoreWriter requires separate per-network activation checks, canonical addresses, ABI and units. No confirmed deployment pair for these hooks was established during this review. Both bindings stay null. No guessed precompile or bridge contract is called. Before enabling capital movement, require a separate audited signing flow, provenance, transfer identifiers, source finality and destination reconciliation. Never use the combined visual display as a settlement balance.

## Verification record

| Check | Before (b9eccb9) | After |
| --- | --- | --- |
| node --test *.test.cjs | 45 passed | 55 passed |
| environments.browser.py | 6 passed | 6 passed |
| trading.browser.js with local Anvil | Passed | Passed |
| unified.browser.py | Not present | 9 combinations passed |
| unified.browser.py --live | Not present | Four sources returned on each network, locally and on the isolated preview |

The existing trading test ran on disposable Anvil chain 99801 with the pinned order-book runtime and mock ERC-20s. It verified wrong-chain protection, exact approvals, creation, partial fill, fee, refund and environment isolation. No funds were moved on public networks. The existing environments suite checked widths 360, 820 and 1366 in Light and Dark, including system preference changes. The new UI suite covered 360, 820 and 1586 in Dark, Light and System with controlled responses. It includes zero and partial results, explicit refresh, CORS errors, reversed RPC batches, stale blocks and account or network changes during reads.

Run the browser checks with Python Playwright and CHROME set to the Chromium executable. Use the README instructions for the optional trading suite. The live mode uses a stub wallet with a public burn address and real public APIs. It is not a test of a specific wallet extension or of a user's private account. Public results can change. On the preview the Elysium / HyperEVM block pairs were 27,177,440 / 54,230,331 on mainnet and 36,886,329 / 72,582,949 on testnet.

```sh
node --test *.test.cjs
python environments.browser.py
python unified.browser.py
python unified.browser.py --live
PREVIEW=https://balanca-unified-preview.julenosinger.workers.dev/ python unified.browser.py --live
```

## Reference material

- [Gateway](https://developers.circle.com/gateway), [supported domains](https://developers.circle.com/gateway/references/supported-blockchains), [EVM balance quickstart](https://developers.circle.com/gateway/quickstarts/unified-balance-evm), [USDC addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses)
- [Elysium contracts](https://elysium.kinetiq.xyz/docs/contract-addresses), [market data](https://elysium.kinetiq.xyz/docs/hypercore-market-data), [trading](https://elysium.kinetiq.xyz/docs/trading-on-hypercore-from-elysium)
- [HyperEVM](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/hyperevm), [HyperCore perpetual account](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals)
