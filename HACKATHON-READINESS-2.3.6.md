# Balança Protocol • Hackathon readiness 2.3.6

**Partial operational validation.** This is a preview with live assets. No public settlement, automated hedge or public LP launch is certified by this release. The [evidence file](automation/evidence/phase236.json) separates signed public quotes, read-only simulations, pre-existing transactions and local runs.

## Problem statement

A small proprietary pool may have inventory for a swap while lacking collateral for the risk it adds. A price on screen alone cannot tell a trader whether that trade can settle. Balança measures the pool and the independent perpetuals account, verifies both sides of the proposed trade and exposes the reason for refusal before asking the wallet to spend funds.

## Live demo

1. Open [Mainnet Overview](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/overview) without a wallet. Compare pool value with hedge fills over 1h, 6h and 24h. Click the exposure and coverage cards. The step in value comes from Treasury deposits.
2. Inspect [Liquidity](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/liquidity) and [Risk](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/risk). Compare base inventory, the inventory target, the observed perpetuals position and the free collateral floor. User balances appear only after connection.
3. In [Trading](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/trading), select USDC as payment. Enter 0.07 as an illustrative maximum. The available exact size depends on live conditions. Connect an ordinary Elysium wallet to request a trader-bound proof. Stop before any approval or transaction unless independently authorized. An estimate cannot guarantee output.
4. Reverse to WHYPE and try 0.001. At the sampled zero margin, watch the increased exposure fail the risk check. A reducing buy can still receive a signed quote. The wallet must separately approve the exact token input if its allowance is inadequate.
5. Inspect [Activity](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901#mainnet/activity) against the explorer. Switch to [Testnet](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/overview) to inspect the native HyperCore snapshot, discrepancy and paused market. The two networks have separate assets, state and failure modes.
6. [Portuguese public labels](https://balanca-automation-preview.julenosinger.workers.dev/?v5=99901&lang=pt#mainnet/overview) are opt-in. English is the default. The translation is partial. Wallet prompts, transaction reviews and some diagnostics retain their English text.

## Protocol architecture and permissionless access

The existing Preview serves the application, public data and scoped quote requests. Private service bindings route each chain to its own coordinator and four role-specific Workers. Mainnet uses balanca-automation-mainnet. Testnet uses balanca-oracle-testnet for the V5 cycle. Durable Object alarms continue every five minutes without a browser. D1 stores snapshots, finality evidence and event cursors separately on each network. The public policy has no administrative renewal interval. A trader submits the final transaction from their own wallet. The owner remains responsible for proprietary liquidity and emergency controls.

## Autonomous agents and atomic swap execution

- The market monitor compares the order book, observed position, available margin and contract limits. The margin manager computes a collateral deficit independently of AMM balances. The hedge agent quantizes reductions without increasing size to satisfy the venue minimum.
- Witness and Reconciler independently attest to position data. Reporter and Verifier check market evidence. The short-lived signatures bind the chain, contracts and trade context. The contract checks the order and reconciles the position inside the successful swap. A revert rolls the entire operation back.
- The continuous service does not need the Treasury online for common swaps. Standalone capital grants and administrative changes keep their own controls. The public proof path is not a custodian, a relayer or a hedge authorization.
- Automated capital transfers and live hedge submission remain uncommissioned. Read [Margin management](AUTONOMOUS-MARGIN-MANAGEMENT-2.3.6.md) before attempting any funding.

## Elysium precompiles integration

ArbSys checks chain context against the RPC block. Testnet EL1Read supplies an independent native mark, oracle, top of book, position and margin for the risk monitor. The measured disagreement changes risk status. Mainnet uses clearly identified external HyperEVM and Hyperliquid evidence when the native status call returns no payload. No Elysium write to HyperCore was demonstrated. [Native calls and evidence](ELYSIUM-PRECOMPILES-EVIDENCE-2.3.6.md).

## Deployment architecture and contract addresses

| Contract | Elysium Mainnet 99901 | Elysium Testnet 99801 |
| --- | --- | --- |
| AtomicAMM | [0xC80648b76312C2F0D8867811e0a4488F6CA001F6](https://elysium.kinetiq.xyz/address/0xC80648b76312C2F0D8867811e0a4488F6CA001F6) | [0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC](https://testnet.elysium.kinetiq.xyz/address/0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC) |
| AtomicProofs | [0x80f295C45c05010b5AB7756827F47CFFd01e8743](https://elysium.kinetiq.xyz/address/0x80f295C45c05010b5AB7756827F47CFFd01e8743) | [0x24CDa32933878143D7D9cE55C4084E724fe27889](https://testnet.elysium.kinetiq.xyz/address/0x24CDa32933878143D7D9cE55C4084E724fe27889) |
| AtomicMandate | [0xaD83788CcAE7A419D91CF4D3b76073641f0E571E](https://elysium.kinetiq.xyz/address/0xaD83788CcAE7A419D91CF4D3b76073641f0E571E) | [0x495345867327EDC68116497b1e2fF46C788364B0](https://testnet.elysium.kinetiq.xyz/address/0x495345867327EDC68116497b1e2fF46C788364B0) |
| WHYPE | [0xbA876237B0F021A6c6D852d6c26E107997cC5E81](https://elysium.kinetiq.xyz/address/0xbA876237B0F021A6c6D852d6c26E107997cC5E81) | [0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234](https://testnet.elysium.kinetiq.xyz/address/0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234) |
| USDC | [0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65](https://elysium.kinetiq.xyz/address/0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65) | [0x7D29d8047B905000459c0E80c34a26CeedcB47b2](https://testnet.elysium.kinetiq.xyz/address/0x7D29d8047B905000459c0E80c34a26CeedcB47b2) |

## Verifiable blockchain evidence

The owner submitted these Mainnet transactions before this release. The receipt block, cost and finalized anchor are recorded in the evidence file.

- [Market open at block 30766931](https://elysium.kinetiq.xyz/tx/0xbdc0968504741141f6cdb2bd43630a68d2255a34eccd4fd3d5bba73b890324ab)
- [0.01 WHYPE deposit at block 30775715](https://elysium.kinetiq.xyz/tx/0xb6a76c3d244ee3e7acaefa84123bc3f86b54440fa643677116b59818985e07d1)
- [0.70 USDC deposit at block 30780011](https://elysium.kinetiq.xyz/tx/0xb898d0b0a4dea8c70ab10894ec6d298d866a9f7d665311c1083431deac58d7d2)

## Security model and limitations

The independently signed quotes stop at wallet allowance in our read-only buy probes. No swap receipt is claimed. Selling into the pool currently increases exposure without the required collateral. Testnet has no proprietary V5 liquidity and is paused. The prototype participation vault has no right to existing inventory. See [security and rollback](SECURITY-AUDIT-2.3.6.md), [analytics and trading](V5-ANALYTICS-AND-TRADING-2.3.6.md) and [regression results](REGRESSION-REPORT-2.3.6.md).

## Competition status

The [organizer guide](https://storage.googleapis.com/taikai-storage/others/87e27e20-f955-11f1-b8a5-e33cb9dba678hackathon.md) and [TAIKAI](https://taikai.network/en/kinetiq/hackathons/ElysiumPrecompilesHackathon/overview) place the build window from 21 January 2027 at 05:00 UTC through 5 February 2027 at 04:59 UTC. Everything in this December release is pre-existing work. Preserve a dated commit boundary for eligible new contributions. Check [rules](https://taikai.network/en/kinetiq/hackathons/ElysiumPrecompilesHackathon/rules) and [bounties](https://taikai.network/en/kinetiq/hackathons/ElysiumPrecompilesHackathon/bounties) again before entering.

Each builder registers. Enter at least one sponsor bounty. For the main track, show a deployed Elysium app, a transaction and how a native precompile changes a decision. Submit a working walkthrough and a video of at most three minutes. The suggested video opens with inventory and capital flows, native versus external prices, signed reducing buy, blocked increasing sell and explorer verification.

The CoinGecko DeFi bounty is a candidate. The optional Mainnet stress path uses /api/v3/simple/price for hyperliquid in USD, the 24h move and update time. It must be fresh to drive the separate stress scenario. It never sets the execution price. We did not verify a sponsor credential or a usable live benchmark on this release. A qualifying demo still requires the sponsor-approved integration, an observed input changing the decision, its endpoint documentation and eligible new work. No registration, video submission or bounty claim was made.
