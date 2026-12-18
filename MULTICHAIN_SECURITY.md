# Preview security and validation record

18 December 2026 · [User guide and matrix](MULTICHAIN.md) · Experimental, independent review pending.

## Signing boundary

**Mainnet wallet approvals, deposits and signed burn intents can move real USDC.** Use Simulation or Public address for evaluation. No wallet authorization was exercised against a live service. No protocol signer, automatic hedge or automated rebalancing exists.

- [Registry](multi/registry.js) checks the selected RPC chain, fresh block, pinned token metadata, hex encoding, code presence, exact decimals and Arc consistency. EIP-1193 switch and add run by request. RPC operators can still misreport data. Code presence does not authenticate proxy implementations.
- [Gateway](multi/gateway.js) supports only same-environment Arc and HyperEVM. For a deposit, verify the selected account and chain, preview the exact call and gas, then review each wallet prompt separately. If necessary clear a smaller allowance, approve the amount and preview again after each receipt. Deposits credit the signer. Existing sufficient allowances remain usable. A confirmed approval can survive a cancelled deposit.
- For a transfer, review recipient, amount, fee cap, domain pair and expiry. The client compares the returned fields with its own specification, including source signer, contracts, tokens, random salt, empty hook and unrestricted destination caller. It checks available Gateway funds and requests GatewayWallet v1 EIP-712 authorization. The signed intent goes to Circle with forwarding enabled. A signature authorizes spending. Fee estimation and balance checks cannot emulate the entire settlement. Address syntax cannot prove recipient ownership. No custom mint or cryptographic verification of Circle attestations is performed.
- Check source receipts by hash and Circle status by transfer ID. Check destination inclusion against the reported block hash. Inclusion can change after a reorganization. Neither a successful receipt nor an attestation alone proves final recipient credit. Verify the actual token events, account balances and source burn independently. No live source-burn finality monitor or automatic accounting is available.
- Browser local storage retains up to 50 operation records per address and network. It contains public identifiers, amounts and recipients. Signatures and keys are never stored. History is local, mutable and incomplete. If storage is lost, look up saved hashes or IDs manually. If a request times out after authorization, a salt alone cannot guarantee recovery. **Do not resubmit** until the wallet, explorer and Circle records are reconciled. Changing tabs cannot revoke a signature. Session storage only resumes simulated transfers.
- Public reads expose addresses to the corresponding providers. Changing context invalidates previews and cancels pending reads. Malformed market responses accrue failures per environment, chain, provider, query and asset. HTTP 429 backs off the provider query group. Three repeated server or recognized transport failures trigger a group cooldown. A bad HYPE response does not shut down other markets. Re-read after cooldown. Independent L1Read and candle paths can fail separately.
- There is no authenticated protocol vault, ownership mapping or live hedge mandate. Personal balances, order escrow and simulated inventory must remain separate. Do not use scenario assumptions as margin rules or production routing parameters.

## Regression and evidence

| Suite | 5f7f4d5 | Branch |
|---|---:|---:|
| Node 24, all root test files | 93 passed | 121 passed |
| environments.browser.py | 6 passed | 6 passed |
| unified.browser.py | 9 passed | 9 passed |
| hardening.browser.py | 3 passed | 3 passed |
| multi.browser.py | absent | 6 passed |
| trading.browser.js | passed | passed |

Run from the root with Node 24, Python Playwright and Chromium. Set CHROME to the Chromium executable. The trading suite requires Node Playwright, ethers v5, Anvil on port 18547 with chain ID 99801 and the original JSON-RPC runtime response as its first argument. The suite verifies its SHA-256 before injecting code on the disposable chain.

```sh
node --test *.test.cjs
python environments.browser.py
python unified.browser.py
python hardening.browser.py
python multi.browser.py
PREVIEW=https://balanca-multichain-preview.julenosinger.workers.dev/ python multi.browser.py --live
# In an isolated session with Anvil already running
node trading.browser.js /path/to/runtime.json
```

- **Synthetic**. Desktop, tablet and mobile cases across dark, light and system, provider doubles, chain changes, quote tampering, balances, mock approvals and signatures, receipt and forwarding responses, circuit recovery, pending orders, margin, stress and simulated reconciliation. Coverage samples combinations. It is not exhaustive. Anvil exercised wrong chain, exact approvals, creation, partial fill, fee, refund and environment isolation.
- **Live reads**. Six networks sampled. The remote Chromium run used a stub account provider with public APIs and RPCs. Both Gateway directions returned fee estimates in both environments. The static preview matched 27 checked files. No extension, hardware wallet, live approval, deposit, burn, mint or real trade was tested. The workspace proxy needed relaxed TLS certificate checks for probes. Repeat through an independently trusted network. Browser app code uses standard HTTPS.
- **Limitations seen**. An intermittent HyperEVM Mainnet block failure cleared on retry. Market reads can time out or be degraded. One Mainnet account with 176 reported positions had inconsistent notional precision. The existing strict check withheld positions while preserving equity, margin and withdrawable values. An initial Circle estimate used a 20-byte zero caller. The comparison now left-pads equivalent address words and still rejects changed fields. The test transport now also reaches L1Read RPC calls.
- **Deployment**. Dedicated Cloudflare preview only. No merge, production update or trading contract change. Release requires an independent review of wallet signing, recovery and verified end-to-end testnet settlement.
