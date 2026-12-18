# Multichain inventory and hedge lab

[Cloudflare preview](https://balanca-multichain-preview.julenosinger.workers.dev/) · [Security and test record](MULTICHAIN_SECURITY.md) · [Audited predecessor](https://github.com/julenosinger/BalancaProtocol/tree/5f7f4d5)

18 December 2026. Record this branch as pre-event work for the [Elysium hackathon](https://taikai.network/kinetiq/hackathons/ElysiumPrecompilesHackathon). Keep a separate delta for work during the build window. The prior market evidence remains intact. An Elysium precompile hedge is still outstanding.

## Test without signing

1. Open Simulation and scroll to **Protocol inventory & hedge**. Select HYPE and Calculate hedge. The initial ten units held, two short and six units of depth yield Sell 6 and two residual units. Compare Thin, Crash and Unavailable. The latter two hold at the default impact limit or missing price.
2. Expand the assumptions. Try a target of 14 and a short position of two. Close the short before opening a long. Try a pending sell of -3 with one already filled. Include that fill in the current position. The remaining order blocks a duplicate. Set margin used equal to equity to test zero opening capacity. Repeat with WHYPE, BTC, ETH or SOL and change the ratio.
3. Expand **Capital router & transfer simulator**. Compare routes, select a deposit or transfer and advance Preview operation through source confirmation, transit, attestation, destination and reconciliation. Reload in the same tab to resume. Reset scenario for a fresh run. Transit leaves the source before crediting the destination. Final balances plus fees must equal initial balances.
4. Choose Testnet or Mainnet, then the chain selector. In **Liquidity**, choose a perp and size, click Read market, compare API and HyperEVM readings where available, then wait 15 seconds and refresh. Change networks mid-read. Revisit the hedge lab on each network. Its inputs stay hypothetical.
5. In **Unified Balance**, choose Public address, enter a public account and refresh. For read-only reproduction use 0x000000000000000000000000000000000000dead. Never send funds to that address. Inspect the original four sources, then Read Arc separately or include Arc in refresh. Check each source independently. The original completion count excludes Arc.
6. Select Arc or HyperEVM. Under **Capital operations** try Gateway fee quote for 1 USDC with your own recipient. Preview displays the fee ceiling and expiry. Try native gas simulation with a funded address or look up a transaction hash on the selected chain. Public mode cannot sign. Switch networks and check that the previous preview clears.

## Capability matrix

All rows support the same scenario lab, external Hyperliquid market reads and public EVM balance reads. Wallet switch and add require a compatible EIP-1193 provider. Monetary operations in the two Gateway columns are wallet paths tested with doubles. Live tests stopped at reads and quotes.

| Network | Chain ID | Native / 18 decimals | Gateway domain | Market on EVM | Deposit and transfer | Observed block |
|---|---:|---|---|---|---|---:|
| Elysium Testnet | 99801 | HYPE | — | ArbSys anchor only | simulated | 36933210 |
| Elysium Mainnet | 99901 | HYPE | — | ArbSys anchor only | simulated | 27352817 |
| HyperEVM Testnet | 998 | HYPE | 19 | L1Read | wallet to Gateway, forward to Arc | 72607143 |
| HyperEVM Mainnet | 999 | HYPE | 19 | L1Read | wallet to Gateway, forward to Arc | 54254609 |
| Arc Testnet | 5042002 | USDC | 26 | external market | wallet to Gateway, forward to HyperEVM | 78028935 |
| Arc Mainnet | 5042 | USDC | 26 | external market | wallet to Gateway, forward to HyperEVM | 37058421 |
| Simulation | — | — | — | EL1Read model only | simulated | — |

The [registry](multi/registry.js) extends the [environment configuration](balances/common.js) with explorer and RPC URLs, GatewayWallet, GatewayMinter, USDC, WHYPE and capability flags. Gateway balance reads retain all twelve configured domains. Only 19 and 26 are paired for operations within one environment. No direct Gateway path to HyperCore or Elysium, CCTP call or live ecosystem bridge is implemented. The existing limit book remains exclusive to Elysium Testnet.

## Observations and units

- See [RPC samples](multi/observations.txt) for block hashes, Wallet and Minter code lengths, raw balances, a retry and independent HYPE observations. Calls used different latest blocks. To repeat from the app console with a selected registry key, run the following read-only snippet.

```js
const c = ChainRegistry.get('hyperevm-testnet')
const signal = AbortSignal.timeout(12000)
console.log(await ChainRegistry.balances(c, '0x000000000000000000000000000000000000dead', ChainRegistry.rpc(c, signal)))
if (c.l1Read) console.log(await ChainRegistry.l1(c, 'HYPE', signal))
```

- HyperEVM HYPE, oracle then mark in USD. Testnet block 72607158, index 135, 111.997 and 63.2619. Mainnet block 54254693, index 159, 65.15 and 65.141. Resolve the unique active perp index from meta each time. Call 0x0807 and 0x0806 at one block with a padded index. Divide uint64 by 10^(6 − szDecimals). Different sampling times make REST gaps diagnostic only.
- Historical Circle fee caps for 1 USDC from Arc to HyperEVM were 0.074883 on Testnet and 0.074782 on Mainnet. Reverse caps were 0.159199 and 0.065748. Repeat quotes changed. No funds were reserved. Public Gateway observations included 5.978 USDC across six Testnet domains and 10.44 on one Mainnet domain.
- Arc native USDC and its six-decimal token view matched after integer division by 10^12. Retain native precision and count once. Elysium WHYPE is a separate 18-decimal balance. Perp equity includes margin. Withdrawable amounts and position notionals are never added to equity. The app deliberately avoids a cross-source net worth based on asynchronous balances.
- The [market reader](market/session.js) feeds the [view](multi/view.js). L2 book sizes are base units, prices USD, funding hourly, basis and spread in bps. Sell impact walks available bids, excludes fees and leaves unmatched size open. RMS uses historical one-minute moves. Quotes expire within 15 seconds. Missing values remain unavailable. Elysium EL1Read lacks a verified deployment and ABI in the reviewed material. The model has no RPC address.
- [ProtocolLab](multi/protocol.js) accepts only simulated protocol lots. The scenario evaluates one market at a time using fixed-point BigInt with 18 places. WHYPE maps to HYPE delta. Committed units remain exposed. Desired perp equals negative inventory deviation times hedge ratio. Limit adjustments by depth, size, slippage, lot and free margin. Dynamic sizing discounts adverse funding. Model assumptions are 5× leverage, 3.5 bps fee, one funding interval and USDC at par. Router scores use micro-USDC fees plus gas, 100 micro-USDC per second and amount times risk divided by 10,000. Eligibility requires available capital, liquidity and gas. Router free collateral is a separate assumption. These comparisons cannot execute.

## References

[Elysium network](https://elysium.kinetiq.xyz/docs/connecting-to-elysium) · [Contracts](https://elysium.kinetiq.xyz/docs/contract-addresses) · [Market data](https://elysium.kinetiq.xyz/docs/hypercore-market-data) · [HyperEVM reads](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/hyperevm/interacting-with-hypercore) · [Arc](https://docs.arc.io/arc/references/connect-to-arc) · [Circle contracts](https://developers.circle.com/gateway/references/contract-addresses) · [USDC](https://developers.circle.com/stablecoins/usdc-contract-addresses) · [Circle flow](https://developers.circle.com/gateway/quickstarts/unified-balance-evm) · [Estimates](https://developers.circle.com/api-reference/gateway/all/estimate-transfer)
