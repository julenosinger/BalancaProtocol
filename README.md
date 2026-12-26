# PROMMX Protocol

**Intelligent Liquidity. Autonomous Execution.**

[Mainnet Preview](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901&lang=en#mainnet/overview) · [Testnet Preview](https://prommx-237-preview.julenosinger.workers.dev/?v5=99801&lang=en#testnet/overview) · [Protocol and demo](PROMMX-REBRANDING-2.3.7.md) · [Funding](PROMMX-MARGIN-MANAGEMENT-2.3.7.md) · [Activation limits](FINANCIAL-ACTIVATION-2.3.7.md)

PROMMX is the public name of Balança Protocol. Existing on-chain identities, signed domains, ledger keys and prior release evidence retain their original names. Public quotes remain subject to liquidity, margin and price checks. Live automated transfers and hedging require separate authority.

## Original simulator

Standalone multi-pair market-making simulator. The dashboard compares inventory hedging against holding the same initial inventory and executing identical customer fills without a hedge.

## Local preview

Serve the repository root including the balances/ directory and all JS and CSS files. Run `node --test engine.test.cjs` for the model checks. No dependencies, wallet, network or keys are needed.

## Scope

This pre-event design baseline adapts an existing Balança HTML simulation. Document any future hackathon changes separately. Simulator prices, orders and positions are synthetic. The two read-only monitors use external data. Only Testnet → Trading can request transactions. This repository has no runtime dependency on Elligentt.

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

For a future Elysium adapter, fetch and validate the network, market, units, block continuity and freshness externally, normalize the clock and reference price, then supply coherent immutable snapshots. Archive inputs for replay. The simulator contains no RPC calls, contract ABI or live order submission. Its floating-point model is unsuitable for settlement.

## Read-only network monitors

Choose **Testnet** or **Mainnet** in the header. Neither environment is selected automatically. The default simulator is offline. For wallet extensions serve the folder over HTTPS or run `python3 -m http.server 8080 --bind 127.0.0.1` and open http://127.0.0.1:8080. No wallet is required to inspect market depth. Run `node --test *.test.cjs` for offline regression tests.

- The selected RPC checks chain 99801 (testnet) or 99901 (mainnet), fetches a block, then reads ArbSys at 0x64 at that exact block. The three selectors correspond to arbBlockNumber(), arbChainID() and arbOSVersion(). These cross-checks use one RPC, not independent consensus proofs.
- Connect wallet uses an injected EIP-1193 provider and requests account visibility only. Select the correct chain in the wallet. The account is used for eth_getBalance via public RPC. No account is sent to Hyperliquid. The display truncates to six HYPE decimals. Disconnect clears local access in this page, without revoking wallet permissions.
- The selected perpetual depth table walks a separate Hyperliquid l2Book snapshot for the selected environment. Its REST data has no Elysium or HyperCore block attestation. It never feeds simulated fills. Book and block expire independently after 15 seconds. Refresh is manual by default.
- EL1Read is pending a confirmed per-network deployment address, ABI, market IDs, unit scales and freshness semantics. ArbSys and REST do not demonstrate a HyperCore precompile integration. Neither monitor sends transactions.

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


## Testnet trading

Open **Testnet → Trading** over HTTPS or localhost. The only book is [WHYPE / USDC](https://elysium.kinetiq.xyz/testnet-explorer/address/0x75F07B1b21389D51cD2b357107c1C79DE7b1180f) on chain 99801. The pinned runtime SHA-256 covers its immutable token addresses, unit scales and fee collector. Orders are snapshots of five consecutive IDs at a time, newest first. Refresh manually. Zero remaining volume means filled or cancelled.

1. Connect an injected EIP-1193 wallet on Elysium Testnet. Keep native HYPE for gas. Selling requires WHYPE (18 decimals), buying requires USDC (6 decimals).
2. Enter WHYPE and a price in USDC per WHYPE. Review and confirm. When allowance is insufficient, the first transaction sets an exact approval. A nonzero insufficient allowance requires a separate reset first. After each receipt, review again to submit the order. Only the seller can cancel an open balance.
3. Use a different account to select Buy and enter a full or partial amount. The app checks quoteFill, rejects unfillable remainders, caps gross payment and sets a five-minute deadline. A 30 bps seller fee rounds up per fill, so tiny trades can pay proportionally more.
4. The public RPC receives the account and transaction simulation, including the intended trade. The app checks the runtime, simulates each operation and rechecks wallet identity before sending a wallet request. Confirm chain, recipient and amounts in the wallet. Switching views cannot revoke a wallet prompt already open. Pending orders never expire automatically. Check the explorer before retrying. Activity is local to the session.

This contract is experimental. The spot book does not execute the simulator's hedging strategy. The Elysium Testnet spot book is unavailable on Mainnet.

### Local trading checks

Run `node --test *.test.cjs`. The optional `trading.browser.js` requires Playwright, ethers 5, solc 0.8.24 and a fresh disposable Anvil on port 18547 with chain ID 99801. Pass the JSON-RPC response from eth_getCode for the above contract as the first argument. The test checks the bytecode hash before installing it on Anvil with local mock tokens. Set CHROME to the Chromium executable. Never reuse this test chain for other work.

## Strategy dashboard

Both Elysium views open on Overview. The header selector changes environments. Connect once per network in this tab. On returning, the app only checks existing permissions via eth_accounts and the wallet chain. No account address is persisted. Disconnect from the account menu to forget the session for that network.

The gear in the header opens **Protocol Settings** for verifying a ContractForge manifest or recovering a public market. Load the same chain and pair as the deployment. The default page still opens Simulation. Direct links such as `/#testnet/overview` and `/#mainnet/balance` open the corresponding Elysium dashboard. The six route names are `overview`, `balance`, `liquidity`, `trading`, `risk` and `activity`.

- **Overview** uses verified reserves and a fresh reference price. The two chart selectors show distinct series. Pool value includes capital flows. The P&L shown covers gross closed P&L from returned Hyperliquid fills in the chosen window only, excluding funding, execution costs, fees and open positions. A chart needs at least two timestamps. Missing observations stay empty. **Review swap** transfers the amount and direction to Trading for review. It never signs.
- **Unified Balance** opens on the wallet cards. Protocol custody stays separate under Capital operations.
- **Liquidity** shows the independent market monitor and the reporter and verifier controls.
- **Trading** contains swap preparation and hedge execution. Only Elysium Testnet provides the separate WHYPE/USDC limit order book.
- **Risk** compares exchange observations with the mandate. Open **Position and margin** for observation, reconciliation, margin updates and suspension. Divergent or expired v4 observations give no displayed hedge credit.
- **Activity** lists contract events, recent fills and exchange orders. Expand individual events for the raw details.

The isolated simulation retains its original comparison chart, scenarios, preview and model activity. See [visual regression checks](VISUAL.md).

## Unified Balance (read-only)

Open Testnet or Mainnet and select **Unified Balance**. Connect a matching wallet or select **Public address** for a separate, temporary read-only lookup. Use **Refresh balances** for all sources or activate the time/status next to a single source. The page intentionally requires an explicit refresh because it sends the public account address to the selected Elysium RPC, HyperEVM RPC, Hyperliquid API and Circle Gateway API. No approvals, signatures, transfers, API keys or private keys are required. All sources are independent; changing tab, account or network aborts previous requests and clears their data. Each source expires independently within 30 seconds of starting its read or of the reported block or account time, whichever comes first. See the [hardening report](BALANCE_AUDIT.md).

- Elysium reads native HYPE, WHYPE and the configured local USDC token. Testnet token addresses match the existing testnet trading book; mainnet addresses are from the Elysium contract-address reference.
- HyperEVM reads native HYPE and Circle native USDC using the corresponding HyperEVM chain and official USDC address.
- HyperCore reports equity, margin used and withdrawable from the default perpetual DEX account via the public API; it is not the complete account valuation (shared collateral, spot, HIP-3 DEXes, vaults and subaccounts are excluded).
- Circle Gateway uses `POST /v1/balances` with USDC and the selected EVM depositor on the 12 configured supported EVM domains; Solana is excluded. Balances are exact decimal quantities, duplicate or unexpected domains fail closed, and missing domain responses suppress the aggregate. Circle Gateway balance is not a local wallet balance. No overall spendable total is claimed because independent readings can overlap during transfers.
- Gateway supports HyperEVM (domain 19), but Elysium and HyperCore are not direct Gateway domains. Future movement requires separately verified ecosystem routes and settlement tracking; never infer executable routes from this read-only display.
- Browser reads were checked on both networks with an injected test provider and a public address. Availability depends on each public RPC or API, browser policy and rate limits. The Elysium Testnet spot book is unavailable on Mainnet.

Run `node --test *.test.cjs` for regression and adapter checks. Include `unified-balance.js` and all files under `balances/`. See [implementation notes, test evidence and integration limits](UNIFIED_BALANCE.md).

References: [Circle Gateway](https://developers.circle.com/gateway), [supported networks](https://developers.circle.com/gateway/references/supported-blockchains), [USDC contracts](https://developers.circle.com/stablecoins/usdc-contract-addresses), [Gateway balance quickstart](https://developers.circle.com/gateway/quickstarts/unified-balance-evm), [HyperCore perps account data](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals), [Elysium addresses](https://elysium.kinetiq.xyz/docs/contract-addresses).
