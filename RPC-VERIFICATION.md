# PropAMM V4 verification incident and recovery

The original [integration preview](https://balanca-propamm-integration-preview.julenosinger.workers.dev/) matched the Worker built from fix/restore-balanca-dashboard at eb9b16b8c60dc94604c8dde5dc170f72333b8414 byte for byte. This identifies the source tree, without relying on a branch label embedded in the Worker.

## Reproduction and scope

Chromium used the owner's 69,010-byte deployment-manifest.json, SHA-256 7f265e77ac42109e87eefc3910d256e2377576d22f7fdfc908abb9520b0d2e5d. Neither the file nor full RPC captures are shipped in this repository or preview.

Opening Testnet started five EVM monitor reads (chain, head, three ArbSys calls) and a Hyperliquid l2Book request. One verification reached another 65 individual EVM requests before it stopped. The 70 EVM requests comprised 3 chainId, 5 block, 2 creation transaction, 2 receipt, 4 code, 53 eth_call and 1 log reads. Up to eight fetches overlapped. The six parallel AMM limit getters triggered three HTTP 429 responses with Retry-After 1 at https://testnet-rpc.elysium.kinetiq.xyz/ on eth_call.

| Getter | Selector |
|---|---|
| maxSkew | 0x50ec40e0 |
| dailyVolumeLimit | 0x0217626c |
| dailyVolume | 0x98c8877e |

The original rejection appeared after 35.65 seconds. There was no D1 history fetch before it. No verification polling loop was observed. The browser called the RPC directly. The generic post error discarded the header and a single rejected getter stopped the Promise group. During controlled batch validation the provider also returned JSON-RPC -32017 rate limits inside HTTP 200. The trace demonstrates throttling, without establishing a provider-wide quota or its attribution to an IP or account.

## Changes and safety boundary

- multi/reads.js, multi/registry.js and balances/common.js schedule allowlisted reads with a 14-second per-attempt timeout, two HTTP slots per provider and chain in the browser, one during Elysium verification, priority over historical work, subscriber cancellation, copied results and in-flight deduplication by category, method and parameters. Up to five reads per Elysium verification batch. Validate every ID before distributing results. Slow down on throttling. Downgrade explicit unsupported batches to single calls. No provider substitution. Other networks use singles.
- HTTP 408/429/502/503/504, timeouts and transient RPC errors get up to three attempts with exponential delay and jitter. Only refused batch members retry when valid responses are available. Longer delays above six seconds return control with a cooldown. Retry-After applies when exposed to browser JavaScript. A category breaker opens after exhaustion. Cooldown is shared within a provider lane. The next allowed read probes recovery. No background retry after abandonment. No wallet, send, order, registration or sync POST is replayed.
- networks.js, trading.js and worker/protocol.mjs route monitor reads through the browser pool, avoid stacked retry loops and scope historical RPC work to Worker invocations. No distributed quota across tabs, users or Worker isolates. No changes to SQL or registration permissions.
- vault/manifest.cjs and vault/snapshot.cjs validate the pinned build, exact schema, ABI and constructor intent before prefetch. Require a canonical finalized anchor covering the creation blocks. Revalidate both creation headers and the chain, pin runtime, limits, token and ledger reads to a fresh numbered head, and recheck its hash during and after observation. The mutable head is a snapshot and can reorganize. Only validated finalized creation transaction and receipt pairs may survive a refresh in memory (60 seconds, 16 entries, chain/provider/hash/block scope). The per-load read map closes before subsequent actions. Runtime, token and changing state are read again on refresh. There is no persistent approval flag. The existing 15-second action guard and 300-second mandate limit remain binding. Slow providers may leave a verified snapshot too old for trading.
- vault/forge-ui.cjs, generated vault/forge-reader.js, monitor.js and the script include in index.html preserve the layout and reset an active verification on network or wallet change. Public selected manifests can be restored unverified per network within the same tab and origin using sessionStorage. Restricted storage, new tabs and new origins can require the original file again. A malformed or partial proof cannot activate a market. Optional Hyperliquid account data and D1 history have independent statuses. The personal wallet is not evidence of protocol reserves.
- rpc.test.cjs, vault/replay.test.cjs and verify.browser.py cover transport, replay and UI behavior. No Solidity, token approval, unpause, execution, native Elysium precompile claim or main branch change.

## Read-only preview evidence

[Isolated Worker](https://balanca-rpc-preview.julenosinger.workers.dev/) matched the build byte for byte, 2,516,562 bytes, SHA-256 fcf35145d9fd0b0dbeed9ad6f54173802bf0a18bc074365a41084e756b91da51. Its independent D1 has an initialized schema and empty market list. No registration or historical sync was requested.

A public Chromium import with four immediate clicks verified one pair. The capture included 27 Elysium HTTP 200 responses with 92 RPC members including monitor traffic and three -32017 errors that recovered. Only two receipt reads were needed. Two earlier local browser runs using live RPC verified blocks 37169140 and 37169326. The final preview run returned WHYPE / USDC, Paused, at block 37169866 (2026-12-20 00:52:08 UTC), hash 0xcda0ff5e7e94b9aa174de3191be685280470143c1e8b321c7fd27b7e4409bcf6. The sampled finalized anchor was 37167765, hash 0xca9beba5552f04458e3e462a419a7fc141df6e2e5f2eb134c7267ba1147b7650.

| Contract | Deployment evidence | Runtime keccak256 |
|---|---|---|
| BalancaAMM 0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8 | 37134427 / 0x466f334e87e6a5e08c46d2f2769248a9478c6cc34991f11bd42d4531b6303ae3 | 0x548d3743ab3ea55c605ea4cd3f7c2b6000ee8817662511f582147d3e18cb2e8b |
| HedgeMandate 0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC | 37135696 / 0xe665c4b75b69db165559ee109468440ef9132e3c6f036deec952aba8ade4c56b | 0x9fc5034bcd2822900998a873e1727dfdeb759a80a889b502f83128499e6e2145 |

Revision 23623ce7edf5c54ebf2587c28bdf163dfdbbb2ba, compiler 0.8.30+commit.73712a01. AMM.hedgeMandate and mandate.vault matched each other. Position market 0x8ecd3371971a7af7af47b6af5ee3876c9cfe238155b094a6a0b7f9fd3e731067. Actual, tracked, reserved and available balances were zero for both tokens. Target 1 WHYPE, exposure −1 relative to target, inventory range 0–2, gross cap 2, skew cap 1, daily limit 10, daily volume 0, max swap 0.1, max mandate order 0.5. These observations do not establish a live hedge or a current price.

| Role | Observed address |
|---|---|
| Treasury | 0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d |
| Guardian | 0xBBE4Bf2D53A4A752c0eF21573FA0162BddafCD12 |
| Reporter | 0x2d9c30b9BF8804f7f5F460dd813b3fAAFdf463e8 |
| Verifier | 0x29372e8Ca6CE268a20a3ED3b0b6FAC4F4BB4fa33 |
| Account | 0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73 |
| Reconciler | 0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383 |
| Operator | 0x39fFB37776Ca2B8B9AE9642221F88B673c0F066f |

## Repeat and roll back

Open the preview, choose Elysium Testnet, then Protocol Settings → ContractForge → Verify deployed reserves → Import deployment manifest. Choose the original file and click Verify & refresh. Wait for Verified at, WHYPE / USDC and Paused. Not registered in this index means the isolated D1 has no history for this address. Do not register, sync or sign. If throttled, wait for the displayed cooldown, then use Verify & refresh in the same tab.

Baseline 206/206 root tests and seven browser suites. Afterward 235/235 (206 existing, 14 transport and 15 recorded replay), eight browser suites and local SQLite/D1 checks passed. The existing browser tests cover simulated environments, six network contexts, themes and screen sizes. The failure test injects a 429 and a wallet-change event. Only the owner-file run on Elysium Testnet used live contract reads. No real wallet, fork, deployment-based Anvil suite or financial operation tested. The lab used a proxy with browser certificate checking bypassed for public tests. That setting is not part of the Worker or application. Recheck independently with normal TLS. No standalone project lint or typecheck script. Syntax, diff and both builds checked.

Use Node with the vault lockfile, Python Playwright and a local Chromium path. Keep captures outside the checkout.

```sh
npm ci --prefix vault --ignore-scripts
node vault/bundle-reader.cjs
node worker/build.cjs > /tmp/balanca-worker.js
export CHROME=/path/to/chromium BALANCA_MANIFEST=/path/to/deployment-manifest.json
for f in *.browser.py; do python "$f" || exit 1; done
export RPC_CAPTURE=/tmp/elysium-reads.json
LIVE_READ=1 PREVIEW=https://balanca-rpc-preview.julenosinger.workers.dev/ python verify.browser.py
node --test *.test.cjs vault/replay.test.cjs
node worker/local-check.cjs
git diff --check
```

Rollback by returning to the original integration preview. To roll back only this isolated Worker, rebuild eb9b16b8c60dc94604c8dde5dc170f72333b8414 in a separate checkout and update only balanca-rpc-preview with the same isolated DB binding. No migration, redeployment of contracts or deletion of storage is needed.
