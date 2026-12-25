# Autonomous Margin Manager • 2.3.6

## Financial state observed on 24 December 2026 in São Paulo

| Measure | Mainnet 99901 and HyperEVM 999 | Testnet 99801 and HyperEVM 998 |
| --- | --- | --- |
| Treasury | 0x228DD6CfE98D736B2EF5e21e3E9e520528549822 | 0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d |
| Dedicated account | 0x9dfF4dD62158C4ff7783bee5c0819bAb117a37aF | 0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73 |
| AMM cash and stock | 0.70 USDC and 0.01 WHYPE | 0 and 0 |
| Account mode and registration | default, missing user role | default, missing user role |
| Available Spot USDC | 0 | 0 |
| Perps equity, used and maintenance | 0, 0 and 0 USD | 0, 0 and 0 USD |
| HYPE perpetuals and pending hedge | 0 and 0 | 0 and 0 |
| Available margin and contract floor | 0 and 10 USDC | 0 and 10 USDC |
| Net shortfall to the floor | **10 USDC** | **10 test USDC** |
| Approved dedicated capital | 0 | 0 |
| Operator | Revoked | Revoked |

The snapshots are point-in-time measurements. Re-read them before a decision. The Info ledger probe found no class transfer in the sampled preceding 24h. A missing user role does not establish authority to use the account. Registration and trading eligibility must be verified. No pending order or silent ERC-20 transfer is counted as margin.

## Accounting and autonomous cycle

The existing alarm runs with the browser closed. It checks the deployed ledger against the selected market, external HYPE index and two position sources. The separate Hyperliquid account probe uses clearinghouseState, spotClearinghouseState, userAbstraction, userRole, userFunding and meta. Account equity less used margin is conservatively rounded to six decimals. Maintenance is recorded separately. A position, freshness or identity disagreement invalidates the decision.

The floor deficit is max(0, floor − free). The incremental lower bound rounds additional position notional divided by the instrument's maximum leverage up to micro-USDC. It cannot size a live margin grant. Actual leverage, fees, maintenance tiers, liquidation buffer and real available capital require a fresh venue-specific review. The manager reports a maintenance breach at or below maintenance and refuses unsupported observations. It cannot guarantee liquidation prevention.

For Mainnet the inventory is long 0.01 HYPE despite its −0.03 HYPE gap to the 0.04 target. With a zero perpetuals position, reducing that long exposure by 0.01 at 70.163 costs about USD 0.70163 in notional. The observed HYPE order increment is 0.01. The [venue's opening minimum](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/error-responses) is USD 10. At this mark a minimum opening order would require 0.15 HYPE after lot rounding. That exceeds the 0.10 position cap, the 0.02 daily hedge cap and the residual to hedge. The planner returns BELOW_MIN_NOTIONAL and leaves exposure observable. It never rounds the proposed order up. Funding the margin alone cannot enable this hedge.

## Capital path and permissions

The archive marks the AMM's 0.70 USDC, V4 reserves, wallet balances, unvested revenue and LP claims outside the funding source. The only supported automatic source is separately authorized, unencumbered USDC in the dedicated account's Spot balance in default mode. Neither environment has an active capital grant.

- The private adapter in automation/activation21/capital236.cjs builds only a venue-specific usdClassTransfer to Perps on that same account. The signed action includes the venue, amount, direction and timestamp nonce. The four proof keys have no role here.
- The journal checks the grant twice, requires spending bounds, explicit validity and emergency status, preflights account state, reserves one unique D1 intent per scope and consumes a one-use capability before submission. There is no EVM simulation method for this venue action. Preflight is a read and policy check.
- A lost reply leaves a durable reservation. Look up the original reference before considering another action. Require a canonical, finalized receipt from the private transport, a unique matching HyperCore ledger credit by hash, time, amount and direction, refreshed free margin and independent reconciliation. A response from the exchange by itself cannot clear the journal.
- The adapters and recovery checks were tested in isolation. The private spending authority, one-time signer and venue finality adapter for live capital remain unprovisioned. No keys, approval routes or automatic transfers were added to the monitor. Without those capabilities the live agent monitors and reports only.
- The existing Operator path remains separate. The code checks role, expiry, gas, available margin, position, pending orders and minimum notional. There is no authorized execution service or connected V5_EXECUTOR and V5_FINALITY pair. No live hedge, partial fill or live fill recovery was demonstrated. Before enabling, require an independent venue grant, order identifiers, lookup of uncertain submissions, partial fill reconciliation and a new risk review. Venue orders are never credited to exposure until the observed position changes.

## Consolidated owner review • no signature requested by this document

1. **Mainnet margin**. Only if increased exposure is intended, inspect [Hyperliquid](https://app.hyperliquid.xyz/trade/HYPE) with the dedicated Mainnet account above. Verify the displayed account, registration, collateral mode and the official USDC Deposit path. The measured target is an additional **10 USDC of net usable Perps margin**, subject to a new measurement. The [official guidance](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/usdc) prefers native CCTP. Check the supported origin, native token, destination, fees, registration and net credit in the live interface before approving any transfer. No origin balance, bridge fee, gas quote or CCTP transaction authorization was supplied. No route from the AMM's Elysium token was assumed. Do not send ERC-20 funds directly to an address based on this report. Verify Perps equity and available margin after fees. In default mode only, a Spot balance may still need a separate Spot to Perps instruction. A one-time deposit can be made separately from any replenishment grant. Finalized transfers cannot be recalled by revoking permissions.
2. **First public swap**. A trader may request a fresh reducing buy on 99901. The historical 0.0008 WHYPE probe required at most 0.056841 USDC for its specific order. That order expired. USDC 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65 and AMM 0xC80648b76312C2F0D8867811e0a4488F6CA001F6 must match. Approve only the newly quoted input if required. The zero-allowance probe stopped before settlement, so there is no reliable public gas estimate for the final swap. Recompute it with the trader's actual allowance and fresh proof. A separate historical approval probe for 0.001 USDC used an estimate of 57,145 gas or 0.00002859250075 HYPE. That probe did not grant an allowance. An unused approval can be reduced to zero in the wallet. The user's independent signature remains required.
3. **Testnet**. Do not open while the price check fails. The official [Elysium faucet](https://elysium.kinetiq.xyz/testnet-faucet) is for network test assets. [Hyperliquid test collateral](https://hyperliquid.gitbook.io/hyperliquid-docs/onboarding/testnet-faucet) has separate eligibility. An account there does not imply Elysium token balances. Treasury reads on 99801 found 0.001 WHYPE, 15 USDC and 0.01695640019404 native HYPE. Once sources are consistent and risk is accepted, the isolated next action is a Treasury review of resume() at 0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC, value zero. The read-only estimate was 51,828 gas at 0.1 gwei or 0.0000051828 HYPE. It opens the market. pause() is a separate emergency action. Initial funding requires separate exact allowances and deposits after opening. A possible small review is 0.001 WHYPE and 0.10 test USDC, subject to fresh balances, separate consent and new gas simulation. Deposit simulation returned EnforcedPause. This is neither a transfer instruction nor a sufficient hedge capital plan.
4. **Hedge and public LP**. Keep both Operators revoked. No nonzero size is recommended with the present mark and caps. No grant or vault deployment is ready for approval. Any future Operator mandate needs a fixed duration, order and daily caps, slippage, independent cancellation and both venue and contract revocation. A public vault requires its own audited deployment and explicit allocation terms. These are not prerequisites to requesting ordinary swap proofs.

No owner has to renew the public proof policy. All limits for new treasury spending, Operator orders, public vault migration and automated funding remain zero in this release.
