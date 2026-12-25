# V5 analytics and trading • 2.3.6

## Why the chart stayed empty

The V5 projection in vault/atomic232.cjs dropped historical points even when the coordinator had stored observations. The chart also required more than one sample. Adding funds changed the current reserve without creating a series that the browser could load.

The existing five-minute alarm now records independent observations and checkpoints. The read-only /api/v5/history endpoint uses the coordinator for the selected chain. The V5 projection matches the release plan, chain, AMM, code expectations, height and hash. Out-of-order replies cannot replace a newer archive. Historic observations cannot make a new swap executable.

1. The monitor samples vault accounting, mark and oracle, book, hedge position, free and used margin, funding and risk. It uses the original observation times.
2. Checkpointing verifies the height, timestamp, block hash and finalized anchor. A delayed block waits for another pass. The catch-up path validates original D1 observations without synthesizing past prices. It processes a bounded batch and retains the original sample.
3. Events are checked against the expected contract, block, transaction, successful receipt, topics, data and log index. Capital, Swap, AtomicTrade, Checkpoint, PositionReconciled and pause changes have separate event identities. The cursor advances in a D1 batch. RPC throttling, an unavailable receipt or a cursor mismatch interrupts advancement.
4. The consumer deduplicates blocks in their actual period. At a shared timestamp it selects the higher observation. A single sample has its own marker. A flat path is valid. The renderer does not duplicate a point to fill a window. The archive can contain more finalized reserve observations than usable valuation points.
5. Time controls filter 1h, 6h and 24h. The exposure and coverage cards switch the existing panel to those series. A zero inventory has no defined hedge ratio. The public view identifies this case rather than assigning 100% coverage.

Pool value in micro-USDC is quote reserves plus the integer floor of base reserves in wei multiplied by the Q18 mark and divided by 10^30. The price source is labeled and validated against HyperEVM. An observation may be suitable for display while outside the execution spread limit. Changes in this value include capital flows and market valuation. A deposit cannot create a hedge fill. Realized gross hedge P&L comes only from deduplicated HYPE closedPnl. A zero fill series requires confirmed observations of no fills. Missing data stays unknown. Funding, unrealized P&L, swap fees and network costs retain separate provenance. Net realized strategy profit after all costs is not claimed. The archive is a rolling observation window, not an audited full-lifetime financial statement.

## Trading and root cause

The shared quote path runs in Overview and Trading. Previously the exact base-size interface could interpret a buy amount as WHYPE even though the payment asset was USDC. vault/payment236.cjs treats sell input as Q18 WHYPE and buy input as a Q6 USDC spending ceiling. Comma and dot decimal inputs are parsed as exact quantities. The inverse buy size uses the maximum edge admitted by the current V5 equation and rounds down. It can intentionally leave part of the budget unspent. The signed order must match direction, size, actual input and minimum output, and its maximum spend cannot exceed the typed ceiling. Never approve the original budget by default.

The off-chain display shows indicative perpetual book prices. Only the signed atomic quote establishes the review terms. The legacy quote() read can revert stale because the atomic price has not been installed. No independent V4 call is used as permission to trade on V5.

| Probe | Verified result |
| --- | --- |
| Sell 0.001 WHYPE | Within the 0.005 size cap. At zero perpetuals the vault grows from 0.010 to 0.011 HYPE. Free margin is zero against a 10 USDC minimum. Coordinator assembly rejects INSUFFICIENT_MARGIN. No token approval or swap is sent. |
| Buy 0.0008 WHYPE | Independent address, four Mainnet signatures. One historical order capped payment at 0.056841 USDC. This direction reduces the long position. |
| Buy 0.0005 WHYPE on Preview 51 | Independent address, four signatures, maximum 0.035470 USDC. The wallet had no allowance. A read-only swapAtomic call reverted at ERC-20 allowance. No settlement occurred. |
| Testnet both directions | The paused V5 market returned MARKET_PAUSED before any spending request. A separate mark versus oracle conflict also exists. |

The original displayed estimate of 0.070268 USDC is not an executed amount. A contemporaneous sale at the new mark will differ. A fresh buy or sell always depends on the actual state and trader. The ordinary trader never needs to connect the Treasury.

## Review, retries and recovery

The review is 60 seconds for swaps and 180 seconds for approvals, wraps, reserve management, administration and reconciliation. Cryptographic deadlines have not changed. The browser rechecks the spending envelope, token, wallet, chain, balances, fees, anchor, nonce, revision, sequence and simulation. It renews insufficient headroom before handoff, waits for expiring reserved nonces and requests a new review on material changes. Proof requests can retry transient reads with bounded delay. An insufficient margin refusal cannot be repaired by retrying the same order. Wallet sends and uncertain transactions never enter the evidence retry loop.

A short network inclusion interval remains possible. The release renews below 8 seconds and refuses a handoff at 5 seconds or less. Wallet latency and inclusion remain external. No promise is made that a user can wait 60 seconds inside a wallet after it receives immutable calldata. Recover an uncertain transaction by hash and verify canonical receipt, events, token movements, vault deltas and sequence before taking any further action.

## Limits of the evidence

The public quorum remains continuous with no owner permit in the tested requests. These tests did not spend gas or settle a real user order. Local two-way trades exercise atomic settlement and reconciliation, including later sequences. Multi-day uptime, live fills, third-party deposits and production execution are pending distinct evidence. See [measurements](automation/evidence/phase236.json) and [regression methodology](REGRESSION-REPORT-2.3.6.md).
