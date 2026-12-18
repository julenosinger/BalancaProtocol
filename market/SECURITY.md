# Market reader security review

Internal review, 18 December 2026. Scope is public read-only diagnostics. No execution, signing, automatic hedge, wallet access, new routes, UI integration or deployment. The code is not a production oracle.

## Closed capabilities

The Kinetiq market data overview describes oracle, mark, spot, book depth, balances, positions and aggregates, including sequencer-supplied HyperCore height and time. The linked quickstart returned HTTP 307 to /docs. The contract list did not provide a verified EL1Read ABI and address pair for either network. No direct funding or collateral interface was verified. This does not prove the deployment is absent. Do not infer addresses from HyperEVM. No EL1Read selector, guessed call or executable fallback is included.

Before enabling a network, require an official network-specific address, interface version, selectors, response lengths, asset mapping, price and size units, signedness, time scale, gas and depth limits, block provenance and failure semantics. Compare known test vectors against independently pinned reads. Reject unexpected chains, empty returns, invalid encodings and stale HyperCore data. Precompile code length alone is inconclusive. Sequencer attestations and custody of protocol inventory need separate verification. No wallet or maker escrow may supply these fields.

## Failure handling

- Production-style reads are limited to the existing network URLs and read methods. Dependency injection is for trusted harnesses. HTTP requests omit credentials and forbid redirects. The client does not authenticate upstream data cryptographically.
- Per-provider deadline of 12 seconds. Observations expire within 15 seconds of request start or earlier based on source time. Future book/block times fail closed. Context freshness only bounds request age. A clock rollback invalidates the active reader. No automatic retries or polling.
- A new scope aborts previous work. Late results cannot mutate a successor. Duplicate RPC IDs, changed block hashes, crossed or unsorted levels and ambiguous metadata invalidate that source. Invalid context fields are withheld independently. Absent fields are never silently set to zero.
- Three consecutive failures or incomplete contexts open a 30-second circuit per environment and provider within the session. HTTP 429 opens immediately for at least 30 seconds, respecting a longer Retry-After. A new call after cooldown probes recovery. Sessions do not share a distributed rate limiter.
- The integer checks cannot establish independent oracle truth or detect all upstream manipulations. Policy thresholds, history and offline scenarios are caller inputs. The public entry point never approves execution. Static reports must never be consumed as a live signal.

## Verification

| Suite | 48d1023 | Phase 2 |
| --- | ---: | ---: |
| node --test *.test.cjs | 69 passed | 93 passed |
| environments.browser.py | 6 passed | 6 passed |
| unified.browser.py | 9 passed | 9 passed |
| hardening.browser.py | 3 passed | 3 passed |
| trading.browser.js | passed | passed |

Node 24.24, headless Chromium and Playwright. The system Chromium wrapper initially pointed to a missing binary. The suites were rerun with a temporary Chromium executable outside the repository. Browser checks used fixtures, no real extension. Local trading ran only on disposable Anvil chain 99801, port 18547 with mock tokens and testnet eth_getCode runtime checked against the SHA-256 pinned in trading.browser.js. It covered wrong chain, approval sizes, creation, partial fill, fee, refund and network isolation. No live transaction was sent.

Synthetic tests cover normal markets, one-sided and thin books, extreme moves and crash, funding signs, oracle loss, basis, precision, timeouts, provider circuits, clock anomalies, identity of markets, stale and duplicate responses, reorgs and simulated inventory. Two offline tests re-evaluate the captured normalized reports. They do not prove live availability.

Live reads used the same reader with a curl transport through the workspace proxy. The proxy certificate was not trusted, so certificate verification was disabled for those diagnostic calls only. The committed fetch transport keeps normal TLS checks. Captures are observational evidence without independent authenticity guarantees. The initial RPC attempts timed out on both networks. Another attempt succeeded on both. A subsequent Mainnet timeout was observed while API data remained available. Captures preserve successful examples, not an uptime guarantee. No EL1Read proof, live protocol account, production slippage model or real hedge outcome is claimed.
