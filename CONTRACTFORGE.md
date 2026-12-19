# ContractForge manifest reader

This branch adds a read-only viewer for one Balança market at a time. It does not publish a contract or register a signer. The existing simulation, journal and wallet are independent.

## Use

Select a live network. Open **Protocol Settings** from the gear in the header, then **ContractForge · Verify deployed reserves**. Select the v1 JSON exported by ContractForge and click **Verify & refresh**. Use the same environment and chain as the deployment. A manifest contains one BalancaAMM and optionally its HedgeMandate. ReserveVault is inherited. Do not import test fixtures into a public network.

The viewer checks the pinned build, ABI, transaction input and sender, chain, receipt block, CREATE address, current runtime hash, compiled non-immutable bytes and role getters. It reads the ledgers at one recent block and the most recent 100 blocks of events. It needs historical receipts and log access. No import result survives a network change. Read-only snapshots do not establish finality or trustworthy oracle inputs.

**Prepare unsigned swap** requires a real address, an unpaused market and a fresh quote. It prepares calldata with the quoted amounts, revision, deadline and account nonce. It does not sign, approve, send or represent a trade as executed.

## Provenance

The trusted artifact in `vault/forge-build.json` is pinned independently of any submitted manifest. The current pin matches the Balança vault sources at `23623ce7edf5c54ebf2587c28bdf163dfdbbb2ba` with Solidity 0.8.30, Paris, optimizer 200, via IR, OpenZeppelin 5.4.0. Regenerate only after reviewing the corresponding source and configuration. The ContractForge branch includes a reproducible generator in `tests/studio-build.mjs` using the optional ARTIFACTS output path.

Run `npm ci --prefix vault --ignore-scripts`, `node vault/bundle-reader.cjs`, `node --test *.test.cjs` and `node worker/build.cjs > /tmp/balanca-worker.mjs` from this repository. The viewer uses the same locked ethers and esbuild versions as the vault. ContractForge is not a runtime dependency.

The independent integration test in ContractForge checks real Anvil receipts, interrupted deployment recovery, rejection of edited ABI, altered identity, an incorrect chain and divergent runtime. No public deployment is implied.
