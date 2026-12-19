# Reserve infrastructure and execution evidence

[Cloudflare preview](https://balanca-vault-preview.julenosinger.workers.dev/) · [Security report](VAULT_SECURITY.md) · [Captured local receipt](vault/sample.json) · [Validation record](vault/validation.txt) · [Base](https://github.com/julenosinger/BalancaProtocol/tree/0d091706d31c143f03153cb5adf18a84e1450615)

18 December 2026 in São Paulo. This entire branch precedes the January 21 – February 4, 2027 ET build window in the [hackathon guide](https://taikai.network/kinetiq/hackathons/ElysiumPrecompilesHackathon). Retain this commit as pre-existing work. Document any eligible competition delta independently, including organizer confirmation, deployed addresses, blocks and order IDs.

**Scope**. The local EVM performs an actual swap of mock tokens and changes owned reserves. A read-only observer joins Swap and HedgeRequested by ID and verifies the post-state. The resulting exposure drives a local paper executor. The browser implements a separate interactive scenario with optional live market observations. No production vault, public deployment, live agent mandate or live HyperCore fill exists. There is no always-on trading service.

## Preview walkthrough

1. In Simulation open Hedge Center and expand Protocol hedge account. Create a paper account. Its label is a scenario identifier with no key. Set the USDC reservation to 4500 and try Simulate swap with the initial positive pool change. The unreserved balance is insufficient. Reduce the reservation to 100 and repeat.
2. Select a strategy. Set the base inventory, commitment, position and target in the existing assumptions. Try a deficit for a buy or a surplus for a sell. Select Prepare hedge to compare requested, eligible, unrouted, limit, worst price and impact. The legacy calculation remains above. Submitted size is capped before submission. Unrouted size was never sent.
3. Submit simulation, Fill half, Mark timeout, reload and select the same chain and asset. Choose Recover paper cycle. Confirm the filled quantity survives and automation stays manual. Fill remaining or cancel. Inspect order history and swap events. Select auto on simulated swap and accept the paper consent to execute on the next scenario swap. Revoke automation to return to manual. A timeout alone never cancels an order. Change the margin threshold to test automatic cash earmarking. Reconciliation and movement of actual capital require separate authorization.
4. In Capital router compare alternatives. Advance a modeled route to see transit and final balances. Earmarked funds cannot be spent on a modeled Elysium swap or route. Automatic allocation reserves a shortfall locally. It cannot send funds. The model assumes USDC at par and treats router HyperCore cash as separate staging cash. Protocol overview and the Unified Balance disclosure show model equity and available, committed, reserved and in-flight capital. The wallet panels remain personal.
5. On a network choose Liquidity, ETH in both selectors, Last market snapshot, Read market and Prepare hedge. The API supplies the book. HyperEVM L1Read is an additional source of oracle and mark observations. Stale, unsupported or divergent observations can cause a hold. Inspect the historical vault demonstration for a local receipt. Use the deployed preview for the relative JSON link.
6. For journal recovery on Arc or HyperEVM connect a disposable EOA and expand Owner journal in Unified Balance. Sign in on each device on the same preview origin with the same account and chain. Inspect the domain and the login text before signing. Sync history, select a row, view the audit and verify the receipts separately. Back up local records imports compatible journal rows from this browser origin only. There is no need to send a transaction to test login. To test concurrency without any user wallet, run the isolated script below.

## Architecture and capabilities

| Context | Chain ID | Vault and hedge registry | Live market inputs | Journal / hedge |
|---|---:|---|---|---|
| Simulation | — | Interactive model | Model | Local paper |
| Elysium Testnet | 99801 | Constructor eth_call and isolated fork | API, ArbSys | Local paper |
| Elysium Mainnet | 99901 | Constructor eth_call | API, ArbSys | Local paper |
| HyperEVM Testnet | 998 | Unsigned preparation | API, L1Read | D1 Gateway, paper |
| HyperEVM Mainnet | 999 | Unsigned preparation | API, L1Read | D1 Gateway, paper |
| Arc Testnet | 5042002 | Unsigned preparation | External API | D1 Gateway, paper |
| Arc Mainnet | 5042 | Unsigned preparation | External API | D1 Gateway, paper |

All six networks have RPC observations and the same scenario controls. Deployment scripts require explicitly verified operator parameters. Only ERC-20 USDC is used for the quote token. Review Arc native USDC gas effects before deployment. No synthetic base asset is automatically mapped to a real token. The existing Elysium order book is separate trader escrow.

- [Vault](vault/ReserveVault.sol) and [AMM](vault/BalancaAMM.sol) share one deployment. A ledger separates fees from proprietary reserves. Commitments and hedge allocations are subsets. Unrequested token transfers remain unallocated. The treasury can withdraw to itself only. There are no LP shares. OpenZeppelin SafeERC20, Math, Pausable and ReentrancyGuard cover token return behavior, exact rounding, emergency controls and callbacks.
- Two separate reporting addresses supply a reference price and a market sample. Micro-USDC per whole base, raw token quantities, bps and Unix seconds are required. The midpoint of oracle and mark is adjusted by half spread, modeled volatility, slippage, absolute funding, size relative to remaining depth, projected exposure skew and a four-bp execution allowance. The swap fee is ten bps. This is a bounded model, not a live oracle deployment. The browser scenario has independently editable assumptions.
- [Mandate](vault/HedgeMandate.sol) separates treasury, proposal operator, dedicated identity and observer. It supports expiring limits, revocation, partial fills, funding, costs, free margin and closure. It does not provision or sign for a HyperCore address. The [observer](vault/observe.cjs) requires a known deployment, runtime, block hash and receipt. It rejects later state changes within the same block. Local tests consume one pinned transaction. Continuous finality monitoring and a trusted live fill source remain release gates.
- [IOC planner](execution/strategy.js) rounds buy limits down, sell limits up, uses five significant digits with the integer exception and the perp precision rule. The signed direction selects asks or bids. Each eligible level is floored to whole lots before VWAP. [Order execution](execution/orders.js) keeps filled and cancelled quantities independent. Paper fills walk the eligible levels. The audit case of bids at 100 and 98 with a 99 sell limit now gives one executable and one residual. The inverse buy is also covered.

## Reproduction

Use Node 24, npm, Anvil, Python Playwright and Chromium. The Solidity build is pinned to solc 0.8.30, optimizer 200, viaIR, Paris and OpenZeppelin 5.4.0. Start testing only on disposable local chains.

```sh
npm ci --prefix vault
node --test *.test.cjs
node vault/compile.cjs
node vault/verify.cjs
node worker/build.cjs > /tmp/balanca-worker.mjs
# Separate terminal, localhost only
anvil --port 18914 --chain-id 99801 --silent
# Run once the chain is ready
node vault/local.cjs
```

To reproduce the fork, restart Anvil on port 18914 with --fork-url https://testnet-rpc.elysium.kinetiq.xyz --fork-block-number 36968745. Run local.cjs again. The recorded run used zero default accounts, five locally funded impersonated test identities on the isolated fork and a read-only relay to avoid hydrating default accounts. Standard Anvil throwaway accounts can also run the harness. Never expose its RPC port publicly. Mock tokens are created locally on both runs.

```sh
# Set CHROME to an installed Chromium executable
for suite in environments unified hardening multi execution reserve; do python "$suite.browser.py"; done
# Disposable identity, isolated preview only. Writes synthetic rows to D1.
node worker/check.cjs
PREVIEW=https://balanca-vault-preview.julenosinger.workers.dev/ python reserve.browser.py
```

The separate trading test follows [these Anvil instructions](MULTICHAIN_SECURITY.md). The D1 test writes a random, non-financial owner record. It signs login challenges only. To reproduce on a fresh Worker apply worker/schema.sql, bind an isolated D1 as DB, and use the output of worker/build.cjs as an ES module. No production resources are required.

### Unsigned deployments

Run node vault/deploy.cjs KEY config.json with an exact registry key from multi/registry.js. Required fields are base, treasury, guardian, reporter, verifier and raw integer strings target and maxSize. Provide chain-specific verified addresses. On Elysium the base must be the registered WHYPE. Review the chain, creation bytes and hash independently. The output does not broadcast. After an actual verified deployment, node vault/mandate.cjs KEY mandate.json accepts vault, runtime (expected code hash), treasury, dedicated account in the account field and reconciler. No value is prefilled. The AMM starts paused and requires authorized resumption. No default approvals or public addresses for these contracts exist.

### Validation

| Category | Base | Result |
|---|---:|---:|
| Node root tests | 173 | 184 passed |
| Browser scenarios | 31 | 32 passed |
| Existing Anvil trading | passed | passed |
| New local and forked AMM | absent | 32 seeded swaps per run plus targeted cases |
| Real D1 | absent | Two sessions, concurrent writes, recovery, replay and isolation passed |

The browser suite samples Dark, Light and System at desktop, tablet and mobile widths. Mainnet and Testnet constructor probes used eth_call with temporary role parameters. They did not sign or submit transactions. The linked evidence distinguishes mock transactions, a fork, public RPC and a real backend.
