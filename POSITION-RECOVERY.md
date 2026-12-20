# Position and margin verification recovery

The [old preview](https://balanca-rpc-preview.julenosinger.workers.dev/) matched the 2,516,562-byte build of f86a4e6b6ee45f78fe3af8d51a733b9107afaf56. The [new isolated preview](https://balanca-position-preview.julenosinger.workers.dev/) matched the 2,529,086-byte Worker build, SHA-256 d7024bb33536edc9b20d444b45a1d9cbe7b81af99e1a89b134d6edfe5cd12ebb. The new Worker uses its own empty D1 schema. No registration, migrations on existing databases, production changes or Solidity changes.

## What was reproduced

Chromium timings below are single observations on December 20 UTC, not SLAs. The browser used the owner's 69,010-byte deployment-manifest.json (SHA-256 7f265e77ac42109e87eefc3910d256e2377576d22f7fdfc908abb9520b0d2e5d). The export and raw responses are not in Git.

| Action | Baseline | New preview |
|---|---|---|
| Import and verify | Last EVM response 27.05 s, then history GET | 34.43 s including history check, last EVM response 28.33 s |
| Compare sources | 30.08 s, 20 Elysium HTTP responses, 9 Info and 7 HyperEVM | 15.50 s, 7 Elysium, 2 Info and 7 HyperEVM |
| Witness | 19.85 s, 22 Elysium and 9 Info, expired before simulation | 9.90 s, 13 Elysium and 2 Info, simulation and gas estimate completed, review dismissed |

The diagnostic prints per-request elapsed seconds, HTTP status, responseStart milliseconds, hostname and method group. Batches count as one response. New Compare responseStart ranges were 352–358 ms on Elysium, 278–281 ms for Info and 266–8101 ms for HyperEVM. Witness saw 350–360 ms on Elysium and 325–326 ms on Info. Cold start, concurrency, backoff, D1 and monitor activity vary. The complete verification is deliberately still expensive.

1. Switching addresses called invalidate(false), which discarded live and archive. Refresh also cleared them before the first network response. The original browser run ended with “No verified deployment selected”. The new run kept the paused market and an explicitly historical block after a wallet-change event.
2. The generic transport converted different fetch TypeErrors into the same network/CORS message. Injecting each error reproduced that message after three attempts. An Elysium OPTIONS check returned 204, allowed POST and allowed origin *. Successful reads were HTTP 200. One baseline aborted request was to Hyperliquid Info. No trace identifies the exact cause of the owner's intermittent browser failure. A proxy would centralize quotas and add another trust boundary without proving a CORS issue. No proxy or provider substitution added.
3. Both buttons previously ran a full manifest refresh, checking deployment transactions, runtime, market data, reserve ledger, limits, recent logs, seven Info resources and index history. Witness took the head at 1.17 s and rejected the review at 19.85 s. The account evidence was new but the EVM block was already too old.
4. Witness explicitly supplied null for the second source. A real failure on Compare instead rejected the entire Promise group. Witness now labels the Info-only step. Compare and Reconciler obtain independent results and preserve single-source diagnostics without granting permission to reconcile.
5. Previously a new evidence digest could generate a different submission key for the same operation. The guarded action now uses chain, signer, mandate, method, next sequence and previous Witness evidence. An unexpired first observation prevents replacement. Pending or uncertain attempts are not resent. A transaction that was never returned by the wallet still requires manual wallet-history inspection. Browser locks and local records are origin-specific. On-chain checks are essential across devices.

## Scope and security

- multi/reads.js adds priority and an isolated position breaker on the existing read-only queue. Monitor work remains lower priority. RPC cooldowns still apply. The historical Worker runs separately. The new position path makes no history requests. Hyperliquid Info retries only clearinghouseState and openOrders, with endpoint cooldown. No retries for wallet requests.
- vault/forge-ui.cjs and generated vault/forge-reader.js keep the selected market and historical display during transport failures. A security mismatch discards the verified context. A same-tab reload restores the network-scoped public manifest from session storage, never a trusted authorization. Reverify after reload. Restricted storage or a different origin may require reimport. The position panel reads first from the mandate and shows the remaining Witness time and required signer. No layout, stylesheet or contract changes.
- vault/reconciliation.cjs rechecks the verified block, runtime hashes, binding, current role separation and live on-chain position state. A new pinned block with freshly read signing inputs is obtained alongside source evidence. Identity, epoch, sequence, first observation, simulation, accounts and timestamps are rechecked before wallet handoff. Calldata is not rewritten behind the confirmation. Cancellation discards stale activity. The 15-second check applies to actual evidence/block time, including time spent reviewing. Expired input requires an explicit new click. A wallet can delay mining after handoff. Contract constraints remain authoritative.
- vault/positions.cjs parallelizes independent chain/header checks and requires a later HyperEVM observation. The first observation's on-chain timestamp starts the 300-second window. Confirmation uses the minimum across the two current observations and the contract also caps it at the first margin. Margin-only updates cannot renew position age. Zero does not count as missing data. Mark/oracle, risk and trading restrictions remain in place.
- After submission the UI distinguishes inclusion from finality, verifies canonical receipt, sender, destination, matching event and resulting contract state. The bounded poll can stop after verified inclusion while finality is still pending. Inspect the explorer and refresh to recover current state. No background signer or resubmission.

## Evidence and tests

At Elysium Testnet block 37257908 (2026-12-20 11:21:18 UTC) the original pair verified paused. AMM 0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8 and HedgeMandate 0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC were bound. The dedicated account was 0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73. Both Info and external HyperEVM L1Read returned 0 HYPE and 0 USD free. HyperEVM block hash 0xc00ad37d046a59dc81ae21e97114e67f60e19efd4d4ca698ab0e1c4a4f70cc18. Minimum margin 10 USDC. The inventory deviation of −1 is relative to target, not a short. A separate curl call with normal TLS validation checked chain 99801, recoveryAdmin, guardian, witness and an empty first at that block. No public Reconciler transaction was possible from that state. No native Elysium read or writer is claimed.

The public Chromium run used the lab proxy with certificate checks bypassed in that test browser only. Its injected provider returned the public Witness address and chain only. It could not sign. No extension control, public signatures, transfers, activation or public reconciliation were tested.

- Original 235/235 Node tests and eight browser suites. New 251/251 and nine browser suites. Includes 15 captured-response tests and 16 new reconciliation.test.cjs tests. position.browser.py replays a capture and simulates wallet changes, errors, expiry, rejection, interrupted and delayed submissions. Existing UI coverage includes six networks, themes, simulation and viewport sizes.
- Worker local SQL checks, browser bundle, Worker build, JS and Python syntax and diff check passed. No project lint/typecheck scripts.
- vault/position-check.cjs passed on disposable chain 31337. vault/reconciliation-local.cjs used an isolated Anvil at 127.0.0.1:18674 with chain ID 99801, the unchanged contracts, mock tokens, separate disposable signers and synthetic observations. Local-only attestPosition 0x0153da3f0d1c92e666864e3ff768a28b0c4d703cda3b3d2832da2b470b4d6e10 at block 8, reconcilePosition 0xe941c90d07c398506a4035d5d73e84daeddec18058e89b38a1ae8a9d1a3d0e85 at block 11. State was recovered between signatures. Sequence became 1, first cleared, position and margin zero, marginFresh true, marginDeficit and riskBreach true, paused true. These hashes are not public.

## Reproduce

Use Node 24, Python Playwright, Chromium and Anvil. Keep the export and capture outside Git. Start a new isolated node for each local command. Use only loopback.

```sh
npm ci --prefix vault --ignore-scripts
node vault/bundle-reader.cjs
node worker/build.cjs > /tmp/position-worker.js
export CHROME=/path/to/chromium BALANCA_MANIFEST=/path/to/deployment-manifest.json
export PREVIEW=https://balanca-position-preview.julenosinger.workers.dev/
LIVE_READ=1 python vault/position-public.py
export RPC_CAPTURE=/tmp/position-capture.json
LIVE_READ=1 python verify.browser.py
unset PREVIEW
node --test *.test.cjs vault/replay.test.cjs
for f in *.browser.py; do python "$f" || exit 1; done
node worker/local-check.cjs
# In a separate terminal, anvil --host 127.0.0.1 --port 18674 --chain-id 99801
node vault/reconciliation-local.cjs
# On another disposable node, anvil --host 127.0.0.1 --port 18673 --chain-id 31337
node vault/position-check.cjs
```

## Owner procedure

1. Select Elysium Testnet, import the original file under Protocol Settings → ContractForge and use Verify & refresh. No need to register, sync, deposit or resume.
2. In Risk → Absolute position and margin, use Compare sources. Confirm the dedicated account and positions. A missing or expired source is not evidence of zero. Check for any prior pending submission.
3. Only if intentionally authorizing the testnet transaction, switch to Witness 0xBBE4Bf2D53A4A752c0eF21573FA0162BddafCD12. Choose Witness · observe position. Review the network, destination, account, quantity, free margin, evidence, gas and deadline. Reject unexpected details. Expiration requires new evidence and approval.
4. After canonical inclusion, switch to Reconciler 0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383. Use Compare sources to recover first. Check the sequence and remaining time. Only if the observations agree and you intend to authorize it, choose Reconciler · confirm position. Review the new evidence and lower margin. Never resend an unknown transaction. If the first observation expired, check the chain and start a new pair.
5. Use Compare sources or Verify & refresh to inspect sequence, validity, position and margin. An included receipt may still be awaiting finality. Keep the market paused.

Rollback by returning to the previous preview. No production switch or schema rollback is needed. Check pending wallet transactions before switching origins. A UI rollback does not reverse chain activity.
