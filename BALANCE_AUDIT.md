# Unified Balance review · 18 December 2026

[Preview](https://balanca-audit-preview.julenosinger.workers.dev/) · [Diff from efd76b3](https://github.com/julenosinger/BalancaProtocol/compare/efd76b3...feature/unified-balance-hardening)

The branch starts at feature/unified-capital-view (efd76b3). The [original pre-event record](UNIFIED_BALANCE.md) remains unchanged. This increment covers account visibility only. Trading, simulation, routes, approvals and protocol hedging were left untouched. No Mainnet writes, new precompiles or production deployment.

## Behavior

Open Unified Balance in Testnet or Mainnet. Choose Public address, enter a nonzero EVM address and select View address. No request is made until refresh. Activate an individual status with a click, Enter or Space, or use Refresh balances for all sources. Back to wallet clears the watched account. The address stays out of URLs and persistent storage. Only selected providers receive the queried address during these reads. The public lookup neither connects nor impersonates the account in trading.

- The existing cards and navigation remain in place. Each status shows local time for its block or account snapshot, or the Gateway read time. Last indicates an earlier successful snapshot whose values have been cleared.
- Disconnected and Ready to read precede requests. Loading lasts while any job is pending. Complete requires four successful sources with no incomplete reports. Partial data covers mixed results, missing domains or unavailable positions. Unavailable indicates no usable or expired data. Stale data indicates expired data without a remaining valid source. A stale source alongside fresh values leaves Partial data.
- Each source has one job, an abort signal, a 14-second HTTP timeout per request and a maximum 30-second snapshot lifetime from request start, shortened by source timestamps. Identity is checked before reads and before accepting responses. Session changes clear all jobs. Individual refresh keeps other deadlines unchanged. A missing or invalid timestamp is distinct from a valid expired block.
- Gateway totals cover the configured 12 EVM domains only. Pending batches are separate. No combined wallet, account or in-flight total exists. The default perp account is not an aggregate portfolio or a protocol hedge. Withdrawable, margin, equity and gross exposure are separate measures.

## Precision and reconciliation

[Hyperliquid tick and lot rules](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/tick-and-lot-size) constrain order prices and sizes. The five significant figure price rule has an integer exception. Perp price decimals are bounded by six minus the asset size precision. These rules do not establish a tolerance for [clearinghouseState](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals) account totals. No reconciliation tolerance was documented in these sources.

The live adapter uses decimal strings and BigInt at 18 places, an application limit, without rounding account equity to a trade tick. The legacy strict helper retains its eight-place interface. Account time, signed accountValue, totalMarginUsed and withdrawable must validate first. Sum positive positionValue magnitudes across both directions and margin modes and compare exactly with marginSummary.totalNtlPos when present. Never add crossMarginSummary again. Missing totals permit only the position-derived gross. Invalid positions, duplicates or any difference withhold both the list and gross, preserving validated account fields. The existing tests retain their strict helper checks.

## Evidence

| Suite | Before efd76b3 edits | After |
| --- | --- | --- |
| Node | 55 passed | 69 passed including all 55 |
| Environment browser fixtures | 6 passed | 6 passed |
| Unified browser fixtures | 9 passed | 9 passed |
| Public lookup browser fixtures | absent | 3 passed |
| Local Anvil trading | passed | passed |
| Live preview APIs, injected wallet | not run in this baseline check | 4/4 sources in each environment |
| Live preview APIs, no provider | absent | Gateway on both networks and Mainnet HyperCore passed |
| Real wallet extension | not run | not run |

Offline Chromium fixtures include Dark, Light, System, desktop, tablet and mobile. Wallet events, network changes, timeouts, HTTP 429, CORS-like fetch rejection, stale data, negative equity, isolated margin and delayed results use controlled inputs. No external service was deliberately rate limited. Local Anvil chain 99801 used the pinned test runtime and mock tokens for wrong-chain protection, exact approvals, creation, partial fill, fees, refund and environment isolation.

The preview was served by a separate Cloudflare Worker. The test environment uses an HTTPS proxy and the live Chromium checks ignored certificate errors for that proxy. These are observed API reads rather than independent attestations. No private keys, extension signatures or fund movements were involved in the live checks.

- Gateway public burn address 0x000000000000000000000000000000000000dead. Testnet returned 5.978 USDC across Arc 5.835, Base 0.128, Arbitrum 0.006 and 0.003 each on Avalanche, Optimism and Polygon. Mainnet returned 10.44 USDC on Base. Visible totals matched domain sums. Allocated percentages summed to 100.0% on both networks. Tiny funded rows may round to 0.0% in the percentage allocation while retaining their exact amounts.
- Public HLP child 0x010461c14e146ac35fe42271bdc1134ee31c703a from vaultDetails on parent 0xdfc24b077bc1425ad1dea75bcb6f8158e10df303. Preview sample 1797599437999 (UTC milliseconds) had 72 longs, 104 shorts and gross USD 2724396.839321 matching the API. Equity was 3245549.8766430002, used margin 136219.841912 and withdrawable 2973110.192758. These public vault values are neither personal balances of the auditor nor Balança positions.
- A first live check required positions unconditionally and failed when they were withheld. Its raw response was not retained. The revised test compares the DOM against the same HTTP response for both outcomes. A separate real sample at 1797599409935 had a sum of 2723478.256311 versus 2723478.2563109999 reported. The adapter kept all three account amounts and suppressed exposure. The reduced [fixture](test/fixtures/hlp-1797599409935.json) contains the reported account fields and tuples of coin, signed size, position value and leverage type. Replay uses its original time. Only the positive control replaces the reported total. The fixture is excluded from the preview.
- An offline test initially detected that missing timestamps appeared stale. Invalid timestamps now fail validation before freshness checks. Public balances and API availability can change. Browser CORS and a real extension still require verification in the intended client.

## Reproduction and file map

Run Node and Chromium with Playwright installed. Set CHROME to the Chromium executable if required. The live scripts require public network access and use the addresses above.

```sh
node --test *.test.cjs
python environments.browser.py
python unified.browser.py
python hardening.browser.py
export PREVIEW=https://balanca-audit-preview.julenosinger.workers.dev/
python unified.browser.py --live
python hardening.browser.py --live
```

For trading use the existing trading.browser.js harness with disposable Anvil on port 18547, chain 99801 and the pinned runtime JSON. Its external test dependencies and runtime were available in the validation workspace.

- c547b6b covers balances/engine.js, balances/evm.js, balances/gateway.js, balances/hypercore.js and hardening.test.cjs.
- b49a242 covers index.html, monitor.js, unified-balance.js, balances/view.css, unified.browser.py and hardening.browser.py.
- The evidence commit adds this report, README.md guidance, the recorded regression in hardening.test.cjs and the reduced JSON fixture.
