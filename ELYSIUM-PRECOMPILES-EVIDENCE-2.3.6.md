# Elysium precompile evidence • 2.3.6

## Native and external trust boundaries

Only a call to Elysium with a matching Elysium chain ID is labeled native. The [implementation](automation/activation21/el1read236.cjs) follows the [official EL1Read reference](https://elysium.kinetiq.xyz/docs/el1read-contract-specs), [available data](https://elysium.kinetiq.xyz/docs/el1read-available-data), [transaction declarations](https://elysium.kinetiq.xyz/docs/el1read-transactions) and [examples](https://elysium.kinetiq.xyz/docs/el1read-solidity-examples). Use the protocol's own per-chain manifest to select the account and index.

| Source | Read and validation | Use |
| --- | --- | --- |
| Elysium ArbSys 0x64 | Height, chain and ArbOS version against a canonical block | Reject mismatched scheduled ledgers and chart points |
| Elysium 0xE15 | status() 0x200d2ed2 and requireLive(uint64) 0xbdbd3099 | Pin a live native snapshot and reject bad status or age |
| 0xE16 | Long input access-list declarations | Encode the declared reads in order without truncating multiword inputs |
| 0x80A and 0x809 | Asset metadata and HyperCore height | Validate identity, size decimals and snapshot alignment |
| 0x806, 0x807 and 0x80E | Mark, oracle and top of book | Track native divergence and block an unsafe hedge recommendation |
| 0x813 and 0x80F | HYPE position and clearinghouse margin for the dedicated account | Compare only observed positions and free margin |
| 0x8EF | Optional funding dispatcher, selector 0x14818eaf | Retain unknown if unavailable. Never substitute an Info response under a native label |
| HyperEVM 999 and 998 | External L1Read | Independent path to the underlying market and account, checked with Info |
| Hyperliquid Info | Public API, candle, book, position, funding and account metadata | Independent collection path. The underlying exchange is shared with L1Read |

## Reproduction

With the dependencies pinned in vault and automation installed, run `node automation/test/el1read236.public.cjs`. The public test issues read-only RPC calls. A historical block may no longer retain native data. Use a fresh pin for a current comparison. The [evidence](automation/evidence/phase236.json) contains the sampled responses, block identifiers and scheduled risk flags. No RPC key is required for this script.

An initial raw request reverted. The working reader constructs the required access list and uses a single Multicall read with runtime hash verification. It obtains the request's actual ArbSys height, then re-reads the exact block, code and pinned status. The initial latest probe alone cannot validate a price. The freshness limit is less than 15 seconds. Numeric conversion uses integer scaling and the verified HYPE size precision. Never use a partial or reorged response to authorize spending.

- **Testnet 99801.** Elysium block 38,104,519, hash 0x22353236b9638f0c8fd99a2897d380092e15183d8da45689274505c5070d0511, returned HyperCore height 826,951,707 and reported age 236 ms. HYPE index 135 had mark 45.6927 and oracle 110.01, a conservative 5,847 bps versus the 100 bps limit. Position, equity and used margin were all zero. Another pin at 38,107,948 showed 46.572 versus 120. The native disparity reproduces the upstream issue independently of browser formatting. Its cause inside the oracle publisher is unknown. No price is replaced.
- **Mainnet 99901.** ArbSys reported chain 99901 and ArbOS 116 at block 30,907,736. The native status probe returned empty bytes on both Kinetiq and PublicNode for latest and pending. Empty data cannot establish an ABI or price. The monitor exposes EXTERNAL_ONLY and uses Hyperliquid Info with external HyperEVM 999 index 159. In one observation mark 70.163 and oracle 70.1545 were within the contract limit. No Mainnet EL1Read success is claimed.
- **Operational effect.** A native price mismatch adds a reason to the risk and hedge flags, with a separate state for an unpaired sample. Scheduled observations are not interchangeable with the fresh evidence needed by the four independent signers. No archived price can authorize a swap.

## Write boundary

The [EL1Write overview](https://elysium.kinetiq.xyz/docs/el1write), [trading guide](https://elysium.kinetiq.xyz/docs/el1write-trading-on-hypercore) and [ABI reference](https://elysium.kinetiq.xyz/docs/el1write-abi-reference) describe action submission, account registration and later processing on HyperCore. Existing V5 does not implement a registered native execution lane. No ABI was inferred for a differently named CoreWriter and no agent rotation, account linkage, live order, callback, or Mainnet writer capability is asserted. Establish the exact network deployment and permissions, receipt handling and fill recovery before any live use.
