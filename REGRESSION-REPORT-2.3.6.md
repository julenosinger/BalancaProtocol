# Release verification • Balança Protocol 2.3.6

Source b0030995b85ef94cb2e9b65e06c41cd2734cdbaa on feature/autonomous-protocol-engine. The starting tree was clean. Isolated release branch feature/hackathon-readiness-2.3.6. Application commit [4dc501c968c49018741fb0f4e8841f845d9d7d3b](https://github.com/julenosinger/BalancaProtocol/commit/4dc501c968c49018741fb0f4e8841f845d9d7d3b). The evidence commit adds documentation and recorded data only.

## Reproducible checks

| Check | Before | Candidate | Result |
| --- | ---: | ---: | --- |
| Core Node | 254 | 254 | Pass |
| Automation Node | 748 | 790 | Pass |
| Total Node | 1,002 | 1,044 | No failures or skips |
| Foundry V5 | 50 | 50 | Pass |
| Isolated participation | 5 | 9 | Pass |
| Fuzz executions | 1,280 | 1,536 | Pass |
| Invariant calls | 2,048 | 2,048 | 64 runs, no reverts |
| Browser suites | 10 | 10 | Pass |
| Additional UX | 60 | 60 | Pass |
| Review clock widths | 3 | 3 | 390, 768, 1440 |
| Frozen visual comparisons | 128 | 128 | 0 differences |

Exact visual equality applies to the replay suite, including desktop, tablet, phone, dark, light and system variants. The new V5 time series and descriptions use real data and differ from the prior empty state. Untranslated wallet text and the clock are kept separate from localized public labels. Live screens were not compared pixel for pixel to historical market values. No test assertion was removed or relaxed.

[Actions for the deployed runtime](https://github.com/julenosinger/BalancaProtocol/actions/runs/51697779819) passed. The first published-asset check observed the previous forge-reader.js at 00:57:04 UTC while release 51 was still staged. After rollout the failed job ran again with the original hash assertion unchanged. All ten jobs passed. The release module SHA-256 is 786900cbb7c2f0e5936d1c8afc6799cd7b2d664c28401039ed4b952683819f72. See [the workflow](.github/workflows/v5-fee-evidence.yml) for pinned setup and the published verification path.

## Test boundaries

- Local wallet cases covered both chains, legacy and typed gas, alternate provider output, lost replies, rejection, nonce locks, delayed finality, role boundaries and repeated requests. These are wallet adapter and runtime checks. No new transaction was submitted with a real extension.
- Both Anvil environments executed buy, sell, standalone reconciliation, public buy and public sell. In Mainnet-shaped Anvil the two public paths consumed 491,755 and 491,717 gas. These are local measurements, not live fee estimates. No public receipt resulted.
- Tests included finalized anchor changes, historical timestamps, no cross-chain joins, order size, free and maintenance margin, unsupported funding authority, escrow exclusion, duplicate credit, native declarations, fallback, invalid price, fee precision, review refresh and delivery uncertainty. An initial remote historical probe was temporarily unavailable. A later direct run verified the original signed envelope, finalized inclusion and independent receipt.
- Published Preview 51 produced 16 screenshots for six tabs and two responsive views per chain. There were no captured page errors. On-chain ledger reads matched the UI at Mainnet block 30,920,772 and Testnet block 38,109,127. These are observed blocks. The historical finalized checkpoints are listed separately.
- The live test of both directions passed independently for each network. On three combined runs and a further instrumented run the Testnet USDC indicative buy did not update within 65 seconds despite the rendered chart. Separate diagnostic reads observed zero ask levels with 17 and 16 bid levels. Only populated books were used for successful indicative checks. Testnet remains degraded. No fake output was added to satisfy the browser test. The absence of a coverage graph at zero inventory is deliberate.
- The exact 0.001 WHYPE sale was refused at coordinator assembly for insufficient margin. A prior probe returned stale candles. A fresh probe reached the risk rule. Four real signatures were verified on the Mainnet buy, followed by the expected ERC-20 allowance revert from a separate address. Testnet offered four identity matches and refused both directions while paused. There is no Testnet four-signature swap claim.

## Operational observation

The first scheduled sample of the final window ran independently of the browser. On Mainnet it completed in 3,189 ms. Testnet took 25,421 ms and marked the account observation unverified. The Testnet event cursor advanced by 4,000 blocks after pacing was added. Prior samples show intermittent RPC errors, delayed event indexing and subsequent recovery. A single measurement cannot establish normal latency or availability.

The planned interval starts 25 December 2026 at 01:05 UTC and ends 28 December at 01:05 UTC, exclusive. Use [observation236.sql](automation/activation21/observation236.sql) independently on balanca-automation-mainnet-db and balanca-oracle-testnet-db. Require 864 slots per chain and unchanged deployment IDs. Check elapsed slots separately from future slots. Report recovered reads, actual error mix, validity, signer health, proofs produced versus denied, average and p95. An empty denominator is unknown. Recheck late finality, graph responses and version history after the interval. No 72-hour certification is asserted here.

## Reproduction

Use Node 24, the checked-in lockfiles, Foundry with solc 0.8.30, Playwright and the same Chromium executable and replay captures on both trees. No funded wallet is required. Use the workflow environment for RUNNER_TEMP, NODE_PATH, CHROME, BALANCA_MANIFEST and RPC_CAPTURE.

```sh
node --test *.test.cjs vault/replay.test.cjs
node --test automation/test/*.test.cjs
(cd automation/v5 && forge test --use 0.8.30)
(cd automation/participation235 && forge test --use 0.8.30)
node vault/bundle-reader.cjs
node worker/build.cjs > "$RUNNER_TEMP/preview.mjs"
node automation/activation21/build234.cjs "$RUNNER_TEMP/public-quorum" --continuous
python3 automation/test/review235.py
node automation/test/ux231.cjs "$RUNNER_TEMP/ux"
node automation/test/tabs233.cjs "$RUNNER_TEMP/tabs"
node automation/test/analytics236.public.cjs
node automation/test/el1read236.public.cjs
node automation/test/capital236.public.cjs mainnet
node automation/test/capital236.public.cjs testnet
```

The last live tests require external providers. See the workflow for the ten browser suites and the paired visual capture. A published quote probe generates a trader-specific short-lived proof when eligible. Its arguments are base units of WHYPE in both directions. The public verification tool does not store signatures, approve tokens or broadcast.

```sh
node automation/test/continuous235a.public.cjs mainnet buy 500000000000000 PublicNode
node automation/test/continuous235a.public.cjs mainnet sell 1000000000000000 PublicNode
```

The release is partially validated. The real two-way settlement, live Operator and capital funding, registered participation, uninterrupted Testnet pricing, independent extension trials, full competition eligibility and the 72-hour evidence remain open.
