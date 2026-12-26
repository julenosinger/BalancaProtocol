# PROMMX Protocol · release 2.3.7

**Intelligent Liquidity. Autonomous Execution.**

PROMMX combines PRO (proprietary or professional), MM (market maker) and X (exchange). Balança Protocol is the previous name. The public identity changed on the isolated Preview, on the six application views, in browser metadata and icons, wallet-facing identity text, operations pages, setup surfaces and current release materials. The symbol is [PX](worker/prommx.svg). The legacy V4 replay fixture keeps the original artwork to permit direct visual comparison.

[Presentation](https://prommx-237-preview.julenosinger.workers.dev/about) · [English](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901#mainnet/overview) · [Português](https://prommx-237-preview.julenosinger.workers.dev/?lang=pt&v5=99901#mainnet/overview) · [Evidence](automation/evidence/phase237.json)

## Short description

PROMMX is a permissionless PropAMM. Traders use their own wallets. Four independent services verify market and position evidence for atomic swaps. The protocol monitors inventory, hedge margin and real-time risk. Autonomous trading of the hedge account remains disabled pending capital, execution limits and approval.

## Technical presentation

**Problem.** An inventory-backed pool must price trades against recent evidence while respecting what the hedge venue can actually execute. A small pool can have enough tokens to sell and still lack eligible collateral to increase exposure.

**Architecture.** Elysium V5 binds a market, a position mandate and an atomic proof verifier. The wallet owns the transaction. Off-chain Reporter and Verifier check the market. Witness and Reconciler check the dedicated account. Short-lived signatures carry the order constraints. A persistent public policy permits generation for any eligible trader without a connected Treasury. An expired order needs fresh evidence. The position update belongs to the atomic swap. A quote never proves settlement.

**Agents and data.** The scheduled monitor, margin manager and strategy evaluate verified reserves, free collateral, position, venue minimum, remaining daily budget and financing costs. An IOC proposal is separate from a fill. Only independent position agreement supports realized hedge exposure. Trading proofs are separate from execution keys. No capital grant, Operator key or financial permission belongs to the Preview.

**Precompiles.** ArbSys anchors chain and height. The Testnet native EL1Read diagnostic exposes the one-sided HYPE book. Mainnet uses clearly identified Hyperliquid Info and HyperEVM L1Read where native status returned empty. These channels observe the same economic market. See the [native evidence and limitations](FINANCIAL-ACTIVATION-2.3.7.md).

## Judge walkthrough

1. Open the [Mainnet overview](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901#mainnet/overview) with no wallet and change 1h, 6h and 24h. Distinguish pool capital from realized P&L.
2. Inspect [balance](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901#mainnet/balance), [liquidity](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901#mainnet/liquidity) and the dedicated margin account. Public inspection is available to everyone. Only a recognized funding address sees Add Hedge Margin. Demonstrate the registration check without sending funds.
3. In [trading](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901#mainnet/trading) compare the USDC buy budget with the WHYPE exact sell amount. A buy quote was signed for a public address. The wallet simulation required allowance. The opposite direction hit the margin floor. Stop before any wallet execution during a read-only demo.
4. Open [risk](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901#mainnet/risk), then [activity](https://prommx-237-preview.julenosinger.workers.dev/?v5=99901#mainnet/activity). Distinguish reserve deposits, payout history and the absence of hedge fills.
5. Compare [Testnet](https://prommx-237-preview.julenosinger.workers.dev/?v5=99801#testnet/overview) and its [native response](https://prommx-237-preview.julenosinger.workers.dev/api/v5/native?network=testnet). Empty asks cannot support an executable price.

## Eligibility and limits

This release is pre-existing work on 25 December 2026. The [official brief](https://storage.googleapis.com/taikai-storage/others/87e27e20-f955-11f1-b8a5-e33cb9dba678hackathon.md) sets the start at 21 January 2027, 05:00 UTC. Archive this tree and its tests before the window. Attribute later contributions by commit, timestamp and public demonstration. Select a sponsor bounty under the [event rules](https://taikai.network/kinetiq/hackathons/ElysiumPrecompilesHackathon). The existing optional CoinGecko USD and 24h stress input rejects stale values. The release snapshot had no fresh reference. No sponsor acceptance, entry or eligible build claim is made.

## Continuity

The repository, Workers of origin, EIP-712 names including Balanca.Operations, plan hashes, market IDs, V4/V5 code, nonces, role addresses and existing storage keys remain unchanged. A new origin cannot inherit a different origin's localStorage or signed-in browser session. Recover pending operations on their originating site. Public financial history continues through service reads. Private journal sync remains at its original origin. The additional local funding log is keyed by both chain IDs, plan and wallet.

The NS lookups for prommx.xyz and prommx.io returned NXDOMAIN. The .xyz RDAP lookup returned object not found, while the .io lookup lacked a usable RDAP service. Neither result guarantees registration availability. No domain purchase, DNS edit or rename was performed. The isolated URL remains the canonical link for this release.
