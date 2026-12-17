# Balança Protocol

Standalone multi-pair market-making simulator. The dashboard compares inventory hedging against holding the same initial inventory and executing identical customer fills without a hedge.

## Local preview

Open index.html with pricing.js, engine.js, networks.js and monitor.js in the same directory. Run `node --test engine.test.cjs` for the model checks. No dependencies, wallet, network or keys are needed.

## Scope

This pre-event design baseline adapts an existing Balança HTML simulation. Document any future hackathon changes separately. Simulator prices, orders and positions are synthetic. The two read-only monitors use external data. No transactions are sent. This repository has no runtime dependency on Elligentt.

The default ETH pool starts with 50 ETH and 150,000 USDC at $3,000 per ETH. An additional $40,000 is reserved for simulated hedge margin. Hedging offsets changes relative to 50 ETH. The initial inventory remains exposed. Net results include this inventory, simulated execution costs and funding. The model uses floating point approximations for illustration only. No liquidation engine, real exchange execution, external prices, contracts or custody are included.

Keep future exchange adapters behind the model boundary. A future Elligentt integration should consume read-only snapshots first, keeping simulated balances out of spendable totals.

## Risk center

- Set the hedge trigger at or below the maximum net exposure. Manual orders and synthetic customer fills share the same limits.
- Stop freezes the simulation, Resume unlocks it, and Play restarts the clock. A loss stop compares strategy P&L with the starting balance and requires Reset. Neither stop liquidates positions.
- Replay reconstructs the current run from seed 147, including successful manual orders, hedge toggles and applied limits. Changing scenario or resetting clears the run and keeps the current limits.
- Margin used assumes 5× leverage. Hedge fills use synthetic depth and separate fee and impact assumptions. During a hedge outage only strictly exposure-reducing trades are accepted.
- Try Flash crash with a $5,000 loss stop and 10× playback. The shock occurs at tick 30. Oracle and hedge outages start at tick 20.

## Pricing lab

Select **Normal**, reset and enter 5 ETH. Compare the quote to **Thin liquidity**. The synthetic book has five levels per side. A 5 ETH order from neutral inventory can be fully offset in Normal, versus 1 ETH at the next eligible tick in Thin liquidity. The simulation models any remainder as open risk. A partial hedge can leave exposure below the next trigger.

Customer buys reduce pool inventory. A positive offset buys perpetual asks and a negative offset sells into bids. Both pricing and hedge accounting walk best prices first. VWAP only includes filled quantity. The price includes inventory skew, a base edge, the positive incremental change in hedge cost (execution impact plus 3.5 bps fee), and a 30 bps reserve on incremental unhedgeable exposure. The reserve is part of the pool quote, not a separate cash transfer. Customer quotes are rounded to six decimals. The cost estimate applies even below the trigger. Actual hedge accounting uses the next eligible snapshot, which can differ. No hedge cost is added when hedging is off.

## Market data boundary

Market accepts a third constructor argument, a synchronous reader of already normalized snapshots. The default is Pricing.synthetic. A snapshot must match the selected market (default ETH/USDC), integer height, timestampMs, bids descending and asks ascending. Rows contain price (USDC per base unit) and size (base units). Each simulation tick represents 1,000 model milliseconds. Missing data, crossed or unsorted levels, nonpositive values, timestamps in the future or older than 1,500 model milliseconds and levels beyond 10% of reference fail closed. These are prototype policy choices.

For a future Elysium adapter, fetch and validate the network, market, units, block continuity and freshness externally, normalize the clock and reference price, then supply coherent immutable snapshots. Archive inputs for replay. This demo contains no RPC calls, contract ABI or live order submission. Its floating-point model is unsuitable for settlement.

## Read-only network monitors

Choose **Testnet** or **Mainnet** in the header. Neither environment is selected automatically. The default simulator is offline. For wallet extensions serve the folder over HTTPS or run `python3 -m http.server 8080 --bind 127.0.0.1` and open http://127.0.0.1:8080. No wallet is required to inspect market depth. Run `node --test *.test.cjs` for offline regression tests.

- The selected RPC checks chain 99801 (testnet) or 99901 (mainnet), fetches a block, then reads ArbSys at 0x64 at that exact block. The three selectors correspond to arbBlockNumber(), arbChainID() and arbOSVersion(). These cross-checks use one RPC, not independent consensus proofs.
- Connect wallet uses an injected EIP-1193 provider and requests account visibility only. Select the correct chain in the wallet. The account is used for eth_getBalance via public RPC. No account is sent to Hyperliquid. The display truncates to six HYPE decimals. Disconnect clears local access in this page, without revoking wallet permissions.
- The selected perpetual depth table walks a separate Hyperliquid l2Book snapshot for the selected environment. Its REST data has no Elysium or HyperCore block attestation. It never feeds simulated fills. Book and block expire independently after 15 seconds. Refresh is manual by default.
- EL1Read is pending a confirmed per-network deployment address, ABI, market IDs, unit scales and freshness semantics. ArbSys and REST do not demonstrate a HyperCore precompile integration. No transaction, order or smart contract is deployed.

Switching environments pauses playback, cancels requests, clears balances and snapshots, detaches wallet listeners and turns off auto-refresh. The simulator keeps its own in-memory runs. Late responses cannot overwrite a different environment. Each environment has fixed endpoints in networks.js and never falls back to another chain. A wrong wallet chain hides the account and blocks balance requests. Reload always starts in Simulation.

| Environment | Chain | RPC | Order book |
| --- | --- | --- | --- |
| Mainnet | 99901 | https://rpc.elysium.kinetiq.xyz | https://api.hyperliquid.xyz/info |
| Testnet | 99801 | https://testnet-rpc.elysium.kinetiq.xyz | https://api.hyperliquid-testnet.xyz/info |

For optional browser checks, install Python Playwright and Chromium and run `python environments.browser.py`. Set `CHROME` to use a specific browser executable. The checks use a simulated wallet and stubbed endpoints.

References [Elysium network](https://elysium.kinetiq.xyz/docs/connecting-to-elysium), [addresses](https://elysium.kinetiq.xyz/docs/contract-addresses), [market data](https://elysium.kinetiq.xyz/docs/hypercore-market-data), [Hyperliquid info endpoint](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint).

## Market selection

Select ETH, BTC, HYPE or SOL against USDC. Switching pairs pauses playback and preserves each run in memory until reload. Risk settings, inventory, orders and replay stay with that pair. Downloaded CSV files include the pair in the filename. Run all checks with `node --test *.cjs`.

Each synthetic market starts with $150,000 of the base asset and 150,000 USDC. Prices at tick zero are illustrative ($3,000 ETH, $60,000 BTC, $50 HYPE and $100 SOL). Depth, default order quantities and hedge targets scale to the same initial dollar exposure. Pass the asset symbol as the fourth Market argument.

The monitor opens on the selected asset and supports independent perpetual selection. These books are Hyperliquid perpetual market data. They do not establish token addresses or spot pools on Elysium. No mainnet transactions or token approvals are supported.
