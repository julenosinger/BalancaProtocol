# Hedge Center and financial reconciliation

[Isolated preview](https://balanca-execution-preview.julenosinger.workers.dev/) · [Security review](EXECUTION_SECURITY.md) · [Observations](execution/evidence/reads.txt) · [Preview digests](execution/evidence/preview.sha256)

18 December 2026, São Paulo. Base [2545f36](https://github.com/julenosinger/BalancaProtocol/tree/2545f36). This branch records **pre-event development**. The [competition](https://taikai.network/kinetiq/hackathons/ElysiumPrecompilesHackathon) builder guide lists January 21 through February 4, 2027 Eastern time. During the event, record the new delta against this branch separately and reconfirm eligibility. The end-to-end Elysium challenge remains open.

## What the preview demonstrates

The path is a scenario swap, a change to simulated token and USDC reserves, a market observation or EL1Read model, a hedge decision, an unsigned order, local execution and fill reconciliation. HyperEVM L1Read is an independent comparison source. Elysium Testnet also supports a separate verified read of the existing order escrow. No authorized PropAMM reserve contract, treasury, hedge account or live executor was supplied or inferred. No actual Elysium precompile swap-to-hedge transaction has been demonstrated.

| Context | Chain ID | Custody | Market | Circle Gateway | Hedge |
|---|---:|---|---|---|---|
| Simulation | — | Scenario | EL1Read model | Replay | Paper |
| Elysium Testnet | 99801 | Verified maker escrow | API and ArbSys anchor | Replay via modeled Arc | Paper |
| Elysium Mainnet | 99901 | Unavailable | API and ArbSys anchor | Replay via modeled Arc | Paper |
| HyperEVM Testnet | 998 | Unavailable | API and L1Read | Domain 19 | Paper |
| HyperEVM Mainnet | 999 | Unavailable | API and L1Read | Domain 19 | Paper |
| Arc Testnet | 5042002 | Unavailable | External API | Domain 26 | Paper |
| Arc Mainnet | 5042 | Unavailable | External API | Domain 26 | Paper |

The [network registry](multi/registry.js) uses the [base endpoints](balances/common.js). RPC observations cover all six chain IDs. The Gateway columns with domains have live estimate and wallet authorization paths, with synthetic settlement tests. The inherited limit order trading path remains Elysium Testnet only. CCTP Standard, ecosystem bridges, HyperCore funding and withdrawals are route simulations only. Gateway estimates and route model fees have different sources.

## Walkthrough without signing

1. **Simulation**. Scroll to Protocol inventory & hedge. The previous baseline calculation is unchanged as a comparison. Use HYPE, Normal, default inventory and signed pool change +1. In Hedge Center click Simulate swap. The new projection prices a purchase by the pool and debits simulated USDC. A negative change sells inventory. Check the two-sided model quote, funding, exposure and margin.
2. **Execution Monitor**. Click Submit simulation. The requested size is visible but filled stays zero. Fill half, then cancel the remainder or fill it. Open history for local IDs, fills and unsigned payload. Prepare another order and reject it after submission. Use an adverse move above the impact limit before submission to force repricing. Re-prepare within the 15-second window.
3. **Strategies**. Change the strategy and choose Prepare hedge. Full targets the entire deviation. Partial uses the percentage input. Dynamic increases that base by five basis points per volatility bp, capped at 100%, then discounts adverse funding. Cost-Optimized applies a fee budget to partial sizing. Manual takes a signed target position bounded by the deviation. A reversal closes first. Test pending orders, used margin, zero inventory, target above inventory, Thin, Crash or Unavailable in the existing lab. Risk limits also include cooldown, basis, volatility and margin utilization. Auto on simulated swap requires consent and applies only to a user-triggered scenario swap.
4. **Read custody**. Choose Elysium Testnet, Liquidity, then Read custody. At block 36968745 the pinned runtime had zero orders, zero WHYPE and zero USDC. Preview reproduced this at block 36969613. Check other networks for the missing-deployment state. This is historical evidence, not a claim about current balances.
5. **Live inputs**. Choose HyperEVM Mainnet or Testnet under Liquidity. Set both market selectors to ETH, select Last market snapshot, choose Exchange API or HyperEVM under adapters, click Read market and then Prepare hedge. Unsupported pairs, poor inputs or stale snapshots can hold. Re-read after expiry. Oracle, mark, funding, open interest, L2 and historical one-minute RMS come from Hyperliquid. The native L1Read observation uses 0x0806 and 0x0807. A live quote can drive a paper order, never a real hedge. The simulated ElysiumCoreWriter adapter displays its unavailable status in the payload. No unconfirmed ABI is called.
6. **Capital**. Expand Capital router & transfer simulator. Compare fees, gas, capacity, time and risk. Advance a CCTP Standard scenario or Gateway deposit through reconciliation. Replay evidence using Valid, Wrong domain, Wrong recipient, Short mint, Timeout, Reorg, Expired and Rejected. Replay constructs synthetic events and exercises the same field decoders. Canonical receipt and finality checks are tested separately.
7. **Unified Balance**. Select Arc or HyperEVM and use Public address to read balances and preview a Gateway fee quote without signing. The original balance cards and refresh controls remain. In wallet mode select an existing local history entry, supply missing transaction or transfer ID and optional burn hash, then Verify selected operation. The lookup control alone reports unverified status. New deployments on another origin cannot access old history. Do not repeat an uncertain transfer on another origin.

## Architecture

- [Custody registry](execution/inventory.js) pins the Elysium Testnet [order contract](https://elysium.kinetiq.xyz/testnet-explorer/address/0x75F07B1b21389D51cD2b357107c1C79DE7b1180f) using the SHA-256 from trading.js. The adapter reads ordersLength(), orders(uint256), token metadata and balances at one block and rechecks its hash. Beyond 32 orders total commitments are marked unknown. Escrow belongs to makers. No wallet holdings are imported.
- [Transport](market/transport.js) limits concurrency to five, shares in-flight public requests, briefly caches book, context and candle data for 800 ms and meta for 10 s, and honors endpoint-level HTTP 429 backoff. The session separates malformed asset responses by asset and query. Provider timestamps and latency appear with the snapshot. Independent snapshots can disagree.
- [Adaptive decisions](execution/strategy.js) reuse the scenario engine with Q18 BigInt, signed funding, lot rounding and the relevant side of the book. Price edges include half-spread, volatility, basis, residual risk and modeled positive execution and funding cost. Inventory skew moves the midpoint. Fees assume 3.5 bps, leverage 5× and one funding interval. Exposure, margin and reserve updates are illustrative. Utilization is a risk proxy, not a liquidation price.
- [Order executor](execution/orders.js) keeps preparation, submission and fills distinct. CoreWriter action 1 with IOC, and Hyperliquid Exchange IOC are unsigned previews. No API agent, live transport, or production risk mandate is configured. The paper ledger is scoped to the current session and resets on context change. User fills assume the estimated price. No queue priority, actual margin tiers, realized trading P&L or market replay is implied.
- [Settlement](execution/reconciliation.js), [journal](execution/journal.js) and [security boundaries](EXECUTION_SECURITY.md) document the separate personal Gateway path.

## Reproduce

Run from the repository root with Node 24, Python Playwright and Chromium. Set CHROME to a compatible executable.

```sh
node --test *.test.cjs
python environments.browser.py
python unified.browser.py
python hardening.browser.py
python multi.browser.py
python execution.browser.py
export PREVIEW=https://balanca-execution-preview.julenosinger.workers.dev/
python execution.browser.py
python multi.browser.py --live
sha256sum -c execution/evidence/preview.sha256
while read -r expected path; do
  test "$(curl -fsS "$PREVIEW$path" | sha256sum | cut -d' ' -f1)" = "$expected" || echo "Mismatch $path"
done < execution/evidence/preview.sha256
```

For the inherited trading test use the disposable chain instructions in [MULTICHAIN_SECURITY.md](MULTICHAIN_SECURITY.md). For the historical fork start Anvil with --accounts 0 --fork-url https://testnet-rpc.elysium.kinetiq.xyz --fork-block-number 36968745 --port 18914. On localhost port 18914 compare eth_getCode to trading.js and eth_call selector 0xbe8acd3f against the escrow. Archival availability may vary.

| Check | Base | Delivery |
|---|---:|---:|
| Node | 121 | 173 passed |
| Environments, Unified Balance, hardening and multichain browser cases | 24 | 24 passed |
| Paper execution browser contexts | absent | 7 passed |
| Local trading on Anvil | passed | passed |
| Read-only historical Elysium fork | separate | runtime and count verified |

The seven additional browser scenarios span 360, 820 and 1366 px with Dark, Light and System. This samples the combinations. The live browser run also obtained ETH prices at HyperEVM block 54272431. With mock capital, a paper order of -5.3367 ETH took residual exposure from 8 to 2.6633 only after a paper fill. The API flagged an oracle gap above the inside spread. It was within the paper basis threshold. No live order was sent.
