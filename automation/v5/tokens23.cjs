'use strict'
// Publicly read bytecode and delegation slots, pinned independently from the wallet.
const wrapSlot='0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc'
const beaconSlot='0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50'
const wrapper='0x88B0e068f77Cb73157dc27C78C80CbcFDb21e24f'
const beacon='0x03BE231DfF6da11F7E0F320bCCb3eEafaDb54DFF'
const usdc='0x49735D0A84434efE861ACc9C62a4dcF43E53eC81'
const code={
 [wrapper]:'0x5c8bd8778c99ee1d97fcf871bc2888edc3300657713f7f4fe608e05ce8e7b01f',
 [beacon]:'0xc56839de3666971ce2ca986d3b5b7e43baf1049b79e51d5180bad2ff542afc3c',
 [usdc]:'0xec38c2f07c2af086825cdfc7baa4d23d57fc0e802fca6b56073ecd8d87a56acd'
}
module.exports={wrapSlot,beaconSlot,wrapper,beacon,usdc,code}
