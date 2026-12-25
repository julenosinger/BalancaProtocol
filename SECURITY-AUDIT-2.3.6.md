# Security review and rollback • 2.3.6

This is a code review with automated and live read-only checks. Independent professional assurance remains outstanding. No authorization is implied by this document.

## Scope and containment

The source branch is feature/hackathon-readiness-2.3.6. No change was made to either deployed AMM, mandate or verifier contract. No approved manifest was regenerated. Main and production were left intact. No key transfer, public contract deployment, wallet approval, swap, margin transfer, order or automated expense took place. This release inherits the existing service bindings, D1 and Durable Object namespaces. The inventory in [phase236.json](automation/evidence/phase236.json) lists binding names and types without their contents.

| Worker | Previous release | Current release | Active version ID |
| --- | --- | --- | --- |
| balanca-automation-preview | 46 | 51 | 52485073-819c-4bf2-834b-26fca846047a |
| balanca-automation-mainnet | 15 | 18 | a2e59957-24da-4fa9-930a-240249175190 |
| balanca-oracle-testnet | 4 | 7 | a42b91a0-d754-43b0-a6fb-b741ea4c58a4 |

The changed services return 100% traffic to the listed versions. The published module digests were compared to the local artifacts. No private signer deployment was needed. Continuous public quotes are scoped to the existing per-network public service and contract conditions. Each role checks its own identity and evidence. A match in the health endpoint proves identity availability at that instant. It is not an executed proof. The Mainnet quote probes independently verified all four signatures. The paused Testnet rejected trades before proof aggregation. No assertion of successful Testnet trade signatures follows from a health check.

## Financial controls

- Live balances, contract addresses, code, token units, EIP-712 domains, trader, swap direction, input ceiling, minimum output, chain, market nonce, revision, sequence, margin and deadline remain checked. Signed market evidence expires on its own schedule.
- A transient read may be retried. A wallet submission cannot be retried by that mechanism. If the hash is lost, inspect the wallet, nonce and transaction journal. Reconcile a matching canonical transaction or resolve uncertainty before considering a separate order. Never infer success from a network timeout.
- Authority is split between proof generation, trader transaction submission, Treasury administration and dedicated margin custody. The proof Workers cannot finance the hedge. The monitor reports positions and funding without write permission. Shared infrastructure and administrator access remain correlated risks.
- Incomplete data, mixed networks, reorgs, unmatched identities, a stopped service and emergency state fail closed for the affected operation. Historical chart points have no signing authority. Public swaps can continue while unrelated financial automation is disabled.
- The archive requires a finalized height covering the exact block, hash, timestamp and a stable final anchor. Event ingestion checks both contracts, the receipt, log contents, transaction and block, and only advances a canonical cursor. During a provider failure the last validated point is historical. A deep finalized reorg or a cursor hash change needs independent revalidation before any repair.

## Public liquidity boundary

The deployed reserve vault restricts capital operations to the Treasury. Ordinary deposits there cannot create individual LP rights. The separate experimental Participation and RevenueParticipation contracts are confined to automation/participation235. No production or preview address was added. A sender can redeem only their own units. Explicit principal accounting ignores unsolicited transfers. Unit issuance rounds conservatively, transfer deltas must be exact, reentrancy is blocked and balance impairment halts unsafe redemptions. Claims cover only segregated assets. This vault cannot trade with existing AMM reserves.

Revenue is separately prefunded by a named distributor and accrues over at least one day. A holder earns only over their holding interval. Index dust and empty periods are excluded from future deposits. Only exact-transfer, non-rebasing token pairs are supported. There is no automatic distribution of existing AMM fees, no strategy loss waterfall and no external capital allocation in the active pool. A separate audit, loss and redemption terms, explicit custody boundaries and approval for any deployment are still required. Do not solicit LP deposits.

## Emergency response

1. Preserve the D1 journal, block evidence and outstanding transaction hashes. Use the existing per-chain emergency control to halt new proof generation if needed. An accepted order may remain valid until its contract deadline.
2. For immediate on-chain risk, an authorized administrator must independently review pause() on the specific V5 AMM. On Mainnet the sampled read-only estimate was 55,379 gas or 0.00002770888265 HYPE. Obtain fresh gas and verify the target before any action. No pause was sent.
3. Cancel confirmed live orders through the authorized venue role, if any. Verify fills, orders and position before releasing any hold. Revocation is distinct from cancelling open orders. Never use a different network as a source of evidence.
4. Preserve all receipts. Confirm balances and canonical state. An application rollback cannot reverse a finalized trade or transfer.

## Release rollback

In Cloudflare Workers & Pages, open the specific Worker, then Deployments. Verify current and target IDs, retained bindings and the exact approved change window. Route the Preview to the prior version first. Revert the affected coordinator only if necessary. Leave all additive D1 tables and existing Durable Objects in place.

- balanca-automation-preview → 09093cb6-662c-4afa-bba2-2d15d05ed8c6
- balanca-automation-mainnet → f6101827-5cfc-4a71-ae08-4f5fcf396d84
- balanca-oracle-testnet → b0d06af2-6ed3-4392-8e25-6019351c0ae0

Check the two chains independently on /api/v5/quorum, /api/v5/live and the six public routes. Verify that no journaled transfer is resent. A rollback to the baseline removes the new analytics functionality. Restart the observation clock on any release change. Use a new reverting commit on the feature branch if a source rollback is warranted. Do not rewrite shared history.
