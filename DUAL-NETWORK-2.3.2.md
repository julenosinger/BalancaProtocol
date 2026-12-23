# Balança Protocol 2.3.2 · Dual network V5

22 December 2026, 22:39 São Paulo. [Machine-readable evidence](automation/evidence/phase232.json) includes separate public samples, local receipts, runtime versions, changed paths and visual hashes. [Source changes](https://github.com/julenosinger/BalancaProtocol/compare/278e1bbe461b43bca18868bcec4a7526586c4be5...69416ff0cfe87607839b01b44e623181f2277910) on `feature/autonomous-protocol-engine`.

## Release decision

| Network | Verified state | Next requirement |
| --- | --- | --- |
| Elysium Testnet 99801, HyperEVM 998 | Partially deployed. One finalized Treasury transaction created two verified contracts. The AMM is paused, revision 0, both balances and both ledger totals zero. | Seven manual wallet reviews remain. AtomicMandate has no code at the checkpoint. |
| Elysium Mainnet 99901, HyperEVM 999 | Read access, proxy checks, native ArbSys and deployment assistant available. No public Balança V5 contracts in this release. | Owner supplies nine public identities and limits. The resulting plan and the spending ceiling need independent review. |

There is no public V5 pilot proof, swap, position reconciliation, hedge, deposit or migration in this release. The owner authorized an eight-step Testnet setup with manual confirmations and four disabled private Worker updates. No wallet transaction was sent by the development tools. No automatic operation, V4 write or Mainnet deployment was authorized. Review and tests here are engineering work, with no professional audit attestation.

## Confirmed deployment and recovery

The [Testnet assistant](https://balanca-automation-preview.julenosinger.workers.dev/v5/testnet) uses [this immutable input](automation/v5/manifest23.json). Its undeployed flag describes the input at generation. Only verified receipts and runtime reads establish progress. Never resume a previous-bytecode plan. Solidity 0.8.30, IR, optimizer 200, Paris, metadata bytecode hash disabled. Plan `0x527f651ab9b72e21f45ed5f63289d0ab0e85d60a15fa74aa11bcad9ebad32ad9`. The gas cap is reviewed separately from the plan hash.

[Transaction 0xaa03ea33537e1de241761c38b8feb0a297fd9e7713e838991c6d21c768eed640](https://testnet.elysium.kinetiq.xyz/tx/0xaa03ea33537e1de241761c38b8feb0a297fd9e7713e838991c6d21c768eed640) came from `0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d`, nonce 17, value zero. Status 1, block 37752498, hash `0x886175459dc09d4108bb10b60e4f156a5564ba9e6351f5cd9fa098ac89b7cd99`, expected Paused event. Gas used 8,204,455 at 0.1 gwei. Actual cost **0.0008204455 Testnet HYPE**. The initial finalized height was 37,751,197. The tag advanced to 37,753,491 and covered inclusion. We matched transaction index, creation bytes, receipt, event, deployed code and repeated block headers against the Testnet RPC. We also recovered the transaction from the Treasury nonce without browser history. Polling started after inclusion, so wallet-to-inclusion time is unknown. This independent read is a single RPC observation. The wallet ceremony still checks its two views.

| Contract | Address | Keccak-256 of runtime |
| --- | --- | --- |
| [AtomicAMM](https://sourcify.dev/server/v2/contract/99801/0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC) | `0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC` | `0x0db4fb322dce3ef1be110378ad02b8808a641b5a0284e11fd115767acc2cbf3a` |
| [AtomicProofs](https://sourcify.dev/server/v2/contract/99801/0x24CDa32933878143D7D9cE55C4084E724fe27889) | `0x24CDa32933878143D7D9cE55C4084E724fe27889` | `0x42a8f34e8265f1ff4ea374a5da79072b89073e842f793417ef2fb572e7da68d8` |
| AtomicMandate, predicted only | `0x495345867327EDC68116497b1e2fF46C788364B0` | Expected `0xdad7778875208555d26776a6f01df167b6b8982e8c18117c23283497a3cab498` |

Sourcify completed both verification jobs with creation and runtime classified as `match`. Native explorer verification encountered HTTP 429. No exact metadata claim. The controller creates AtomicProofs internally. Never create it separately.

## Continue the ceremony

1. Connect only `0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d` to [Testnet deployment](https://balanca-automation-preview.julenosinger.workers.dev/v5/testnet) on chain 99801. Use one tab and avoid unrelated Treasury transactions. The last read at block 37,755,269 found 0.00738894777404 HYPE and latest and pending nonces 18. Recheck in the wallet.
2. Review the plan above. If the first receipt is missing in this browser, paste the transaction hash above into **Next transaction hash** and choose **Verify & recover**. Never repeat the first creation. If a newer transaction exists, verify it in order before advancing.
3. For step 2 select **Check & simulate**. Verify creation of AtomicMandate, nonce 18, value zero, predicted address above, constructor arguments `0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC`, `0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73`, `0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383`, input hash `0x1b30097dbdea228b6a4afa4f1e1952a23fb2370c4fc7b3ba3f712ec180b0392a`. One extended RPC review was throttled. A subsequent pinned eth_call at block 37,754,753 returned the expected runtime. Estimated 3,843,343 gas at the sampled 0.10002 gwei, about 0.00038441 HYPE. No step 2 receipt. Absolute limit 5,000,000 gas at 0.12 gwei, or 0.0006 HYPE.
4. Choose **Confirm in wallet** only when the two current views agree and the review is correct. The administrative review lasts 180 seconds, separate from financial data validity. Wait for finality. Use **Check & simulate** again before every next action. On an ambiguous submission use the hash and **Verify & recover**. A changed nonce, plan, implementation, receipt or reorg requires investigation, never a blind retry.
5. Review in order, with zero value and at most 200,000 gas per step. Nonces 19–24 call setGuardians, setLimits, setRisk, bindMandate, rotateObserver on V5 only, then configure the zero Operator. The binding is permanent. Check the raw arguments in the manifest before confirming. Max gas for all eight steps is 16,400,000 at 0.12 gwei, or 0.001968 HYPE. Steps 2–8 together have a ceiling of 0.000744 HYPE. No approval to open, fund or trade is implied.
6. Check all eight receipts once more. Require the verified AMM, proofs and mandate, revision 5, sequence 1, role epoch 1, paused market, empty tracked reserves and revoked Operator. Publish the mandate source using the verified creation hashes. **Open verified V5** uses the validated record in that browser. A shared V5 record requires the separately checked network receipt pack. Default V4 views stay distinct.

Testnet limits in HYPE units are target 0.004, max swap 0.0005, inventory 0–0.01, gross ceiling 0.02, deviation 0.006, daily swap 0.002, position 0.01, residual 0.005, daily hedge 0.002. Minimum margin is 10 USDC. HYPE size precision on the external market in this sample was two decimals. The 0.01 lot is larger than the pilot daily hedge limit. Do not round orders up to force a fill.

## Independent Mainnet path

[Mainnet setup](https://balanca-automation-preview.julenosinger.workers.dev/mainnet/setup) accepts public addresses only. Treasury is an independent EOA. Keep Guardian, Recovery Admin and Dedicated Account outside the services. Assign distinct Reporter, Verifier, Witness, Reconciler and Operator identities under separate custody. No Testnet accounts or inherited limits. Check balance and nonce, enter limits, choose **Validate & export roles.json**. Save the original input securely. In [Mainnet deployment](https://balanca-automation-preview.julenosinger.workers.dev/v5/mainnet), import the file, enter an independently approved gas price ceiling in gwei, then **Load & check plan** and **Export manifest**. Verify all predicted addresses, bytecode, spending and parameters before any authorization. Use the original file and ceiling for recovery. Completing Testnet is not a prerequisite.

The Mainnet reads pinned WHYPE `0xbA876237B0F021A6c6D852d6c26E107997cC5E81` (18 decimals) and USDC `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65` (6), including implementation and beacon slots. Hashes and heights are in the evidence. Revalidate on each review. Anvil with fresh Mainnet-profile identities used 12,499,367 gas. At the Mainnet sample of 0.5 gwei this illustrates 0.0062496835 HYPE. It is neither a live deployment estimate for an assigned wallet nor a spending approval.

## Runtime and financial safeguards

- [V4 Testnet](https://balanca-automation-preview.julenosinger.workers.dev/#testnet/liquidity) at block 37,752,949 remained open with 0.004 WHYPE and 5 USDC actual and tracked, zero commitments, revision 10. Operator zero, sequence 2, reference time zero. [Mainnet](https://balanca-automation-preview.julenosinger.workers.dev/#mainnet/overview) reports absent contract balances as unavailable. [Live liquidity capture](automation/evidence/phase232/Add.png) and [Mainnet import screen](automation/evidence/phase232/mainnet-light-1440.png) are read-only browser captures.
- V5 adds a Treasury-only paused isolated-pilot selector sharing the one-shot digest. Unsolicited surplus cannot be credited, swept or mistaken for a deposit. Both tracked totals must remain zero. The original strict selector remains. Other V5 release hashes were regenerated and checked through independent deployment simulations. No V4 Solidity changed.
- The wizard uses a Treasury and chain lock across local tabs, a per-plan receipt journal and receipt revalidation. Separate devices still need nonce coordination. Verified V5 routes reuse the existing liquidity, wrap, inventory and swap components. Multi-asset deposits are separate wallet transactions. Verified market selection requires all eight receipts. Unsupported or incomplete V5 scopes do not silently write to V4.
- Overview and Trading request the same typed proof bundle. Allowance and execution remain distinct. The client checks EIP-712 identities, chain, trader, side, integer size, nonce, sequence, revision, price, min output, expiry, block and simulation before a manual swap. A changed or uncertain transaction must resolve through the journal. No live V5 liquidity or trading was tested with capital.
- Testnet Info and HyperEVM L1Read both reported HYPE index 135, mark 56.1645, oracle 100. The rounded-up gap of 4,384 bps exceeds 100. Position and free margin were zero, no open orders. Price divergence and insufficient margin for risk increases remain real. V4 additionally lacks recent on-chain reference and market observations. Mainnet HYPE index 159 had mark 67.282 and Info oracle 67.2865 with external oracle 67.269 on a separate block. A compatible price sample proves no deployment, liquidity or collateral. The observation paths share underlying HyperCore economics.
- Native ArbSys at `0x0000000000000000000000000000000000000064` returned chain ID, height and parent on both networks, ArbOS 116. [AtomicAMM](automation/v5/src/AtomicAMM.sol) enforces native chain identity on creation. Private validation compares the ArbSys parent and height to the RPC anchor and refuses a mismatch. [Official market data](https://elysium.kinetiq.xyz/docs/hypercore-market-data), [addresses](https://elysium.kinetiq.xyz/docs/contract-addresses) and [trading guide](https://elysium.kinetiq.xyz/docs/trading-on-hypercore-from-elysium) did not establish a callable EL1Read or ElysiumCoreWriter address and ABI pair in either environment. HyperEVM L1Read is external. No claim of native order execution.

## Cloudflare and activation boundaries

| Existing Worker | Current version | Prior version |
| --- | --- | --- |
| balanca-automation-preview | 57fbf9cc-4a1a-45d4-bfa9-afec750db0bf | a6c0fbae-348a-4f1f-a0b2-01db3e17bbdd |
| balanca-witness-testnet | d6754067-bed3-475e-bde4-7e9952be197c | 337d49fe-7251-43e7-875e-cae1e90c4c0b |
| balanca-reconciler-testnet | 524a7297-de66-42b5-ad35-f965b9a9f7b2 | 519c704c-df23-4e0c-8205-3e6213ff48af |
| balanca-reporter-testnet | 0f8cda9d-16fc-4f47-965b-279ee751a51e | 1ff6d406-003b-4e6c-8508-0fe5ede88f11 |
| balanca-verifier-testnet | b9041b16-c584-4b6f-ae97-c6e171847925 | f5f35b39-e61d-4907-8059-84b51601e1a1 |

Downloaded modules matched the local SHA-256 hashes in the evidence. Preview SHA-256 `d590372008866cb25ed2a8e4abf30017327d808e8ea836185b757d53d866f77b`. Binding sets preserved. The four private Testnet services have workers.dev disabled and public fetch is denied. [Diagnostic sample](https://balanca-automation-preview.julenosinger.workers.dev/api/v5/pilot) found matching Witness and Reconciler identities, absent REPORTER_PRIVATE_KEY and VERIFIER_PRIVATE_KEY, and partial deployment for all four. Identity is distinct from on-chain authorization. No Operator service or Operator signing credential was provisioned. No secret changes, D1 migrations or Mainnet Worker changes. All four remain AUTOMATION_ENABLED=false, DRY_RUN=true, AUTO_HEDGE_ENABLED=false, MAX_DAILY_WRITES=0.

The opt-in operational build is separate. Before a separately approved activation, rebuild against the verified network manifest, check each private role, apply the additive pilot-store23.sql and leases232.sql to that network's own D1, and verify the stopped state. Keep preview V5Read bindings separate from private operational entrypoints. Route V5_TESTNET or V5_MAINNET only to the corresponding V5Coordinator with the correct private role bindings. Those two operational bindings are absent today. A quote request without quorum returns NO_AUTHORIZED_QUORUM. No unrestricted HTTP method manages grants or signs data.

The private admin module prepares a Treasury EIP-712 permission for one purpose, grant generation, finalized checkpoint, trader, side, size, bounds, nonce, revision and sequence for at most five minutes. Installation checks two finality views. Pilot, two-party position reconciliation, four-party trading and IOC proposal paths remain separate. Each signer reads independently. An interrupted round may recover the same unsigned challenge and digest. A new digest waits for expiry on chain and locally. Emergency stop prevents new work. It cannot retract already released signatures or mined transactions. One Cloudflare administration boundary is a shared risk.

Operator requires a dedicated address, explicit mandate, daily and gas limits, verified V5_EXECUTOR and V5_FINALITY services. The journal records proposals, deterministic client IDs, receipt checks and partial fills. Recover uncertain states by reference, never resubmit blindly. Only observed positions inform effective exposure. No live execution adapter, automatic continuous renewal or activated signing service is claimed. A complete production activation requires separate operational acceptance and secrets in the appropriate private service only.

## Regression evidence

| Check | Before | After |
| --- | ---: | ---: |
| Node | 691 | 729 passed, 254 application and 475 automation |
| Foundry | 47 | 50 passed |
| Fuzz executions | 768 | 1,024 |
| Invariant calls | 2,048 | 2,048 with zero actor reverts |
| Browser suites | 10 | 10 passed plus Trading |
| Historical deterministic views | 128 | 128 identical pixels and geometry |

The additional 60 UX views across 390, 768, 1440 and 1920 widths and Dark, Light and System had 41 identical captures, 12 changed deployment views and seven differences of one RGB level in 1–15 pixels. No masking. A separate 12-layout Mainnet setup test used local wallet and RPC fixtures against the final preview. The live dual-network test used the actual preview with no RPC interception and checked both assistants, the open V4 ledger, positive exposure and absent Mainnet reserves.

Two additional old live probes failed as written. Phase 1.9 liquidity-preview19.py line 33 requires Paused. Phase 1.8 live-preview.py line 70 requires $0.00. The observed V4 was Open with $5.22 at sampling time. Those scripts remain unchanged. The current-state checks are in dual-preview232.py. The aggregate including the two historical probes is not all green. Existing bytecode pin tests were updated to assert the new authorized release. Earlier harness setup and RPC timing failures were investigated and the affected suites rerun. No old failed response was counted as a transaction.

Local Anvil used fixture roles, tokens, ArbSys, exchange and time. Both profiles completed all eight actions with browser recovery. Testnet-profile atomic buy, sell and reconciliation used 491,699, 491,642 and 344,588 gas. Mainnet-profile results were 491,774, 491,708 and 344,615. Reorg tests reported REORG. Local workerd exercised D1, alarms, a lost reply and two local receipts. All six opt-in service builds per profile denied unauthorized requests with zero outbound calls. These tests do not measure public financial execution.

### Reproduction

Use the repository's pinned vault dependencies, Node, Foundry with solc 0.8.30, Chromium, Playwright, Pillow and Miniflare. Run from the project root. Use the original baseline checkout to create the visual baseline directory before comparing. Set CHROME to the Chromium binary.

```sh
npm ci --prefix vault
node automation/v5/derive.cjs
(cd automation/v5 && forge test)
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
for suite in *.browser.py; do python "$suite" || exit 1; done
python automation/test/visual.py /tmp/v5-after /tmp/v5-before
node automation/test/private232.cjs /tmp/v5-private-check
node worker/build.cjs | sha256sum
python automation/test/setup21.py
python automation/test/deploy23.py
python automation/test/dual-preview232.py /tmp/v5-live
node automation/v5/audit232.cjs testnet --recover 37751767
```

Use a fresh local Anvil for each rehearsal on port 18689, chain 99801 or 99901, base fee and gas price 100000000 and no priority fee. Run `node automation/v5/rehearse23.cjs --wallet --browser` and append `--mainnet-lab` for 99901. For the full operational integration use a separate fresh Anvil on 18682 and `node automation/v5/lab.cjs testnet` or `mainnet` with V5_MULTICALL pointing to a local JSON file containing the verified Multicall3 code. For source verification after the second creation, supply the two verified transaction hashes in order to `node automation/v5/verify232.cjs testnet AtomicMandate --submit-source HASH17 HASH18`. The command submits source to Sourcify only.

## Demo and rollback

The [official brief](https://storage.googleapis.com/taikai-storage/others/87e27e20-f955-11f1-b8a5-e33cb9dba678hackathon.md) and [TAIKAI](https://taikai.network/kinetiq/hackathons/ElysiumPrecompilesHackathon) put the build window at 21 January 2027 05:00 UTC through 5 February 04:59 UTC. All work here predates that window. Keep a boundary commit and list only work actually delivered inside the window as new. At least one sponsor is mandatory. Candidate bounty **Coingecko - Best DeFi Protocol Powered by the Coingecko API** would require documented API inputs driving an observable decision such as a liquidity cap, a working demo, a named write-up and a video up to three minutes. It is not implemented or submitted here. Native HyperCore functionality still needs separate proof.

For a live demonstration show the public creation, verified source, ArbSys gate, separate V4 reserves, paused V5 and divergence rejection. Show the dual wallet preparation and the local atomic trades clearly labeled Anvil. Only add public swap or hedge footage after a matching receipt and, for HyperCore, verified fills and independent position changes.

For rollback stop new grants, leave automation disabled and preserve every receipt and journal. Use the Cloudflare deployment history of the five named Workers only. Version `fc46a353-4d21-416b-8954-d75deaaf00f2` is a compatible preview before the final Mainnet fee label correction. If reverting to the prior release table, suspend the V5 ceremony first. Old bytecode cannot continue this plan. Keep data, bindings, secrets, DO namespaces and prior releases intact. Revert application commits on the feature branch after review, never rewind the on-chain nonce. A web rollback cannot undo creation. Inspect the chain and resume only with the current approved package.
