'use strict'
// Exact V5 wire types. No source of truth for addresses or network selection.
const E=require('ethers')
const order='(address trader,bool buy,uint128 size,uint128 maxIn,uint128 minOut,uint64 deadline,uint256 nonce,uint256 version,uint256 sequence,uint64 height,bytes32 anchor)'
const observation='(address user,bytes32 market,uint256 next,int128 size,uint128 freeMargin,uint64 observedAt,bytes32 evidence)'
const pair='('+observation+' info,'+observation+' read,uint64 firstHeight,uint64 nextHeight,bytes32 firstBlock,bytes32 nextBlock,uint32 sourceChain,uint16 asset)'
const market='(uint128 oracle,uint128 mark,uint128 depth,uint64 time,uint16 spread,uint16 volatility,uint16 slippage,int16 funding)'
const prices='('+market+' feed,uint128 price,uint64 time,bytes32 book,bytes32 sourceBlock)'
const args=order+','+pair+','+prices+',bytes[4]'
const fragments=[
 'function prime('+args+')',
 'function swapAtomic('+args+') returns(bytes32)',
 'function reconcileAtomic('+order+','+pair+',bytes,bytes)',
 'function nonces(address) view returns(uint256)',
 'function sequence() view returns(uint256)',
 'function positionScope('+order+','+pair+') view returns(bytes32,bytes32,bytes32)',
 'event Primed(uint256 indexed version,bytes32 indexed book,uint128 price,uint256 validThrough)',
 'event Checkpoint(bytes32 indexed scope,uint256 sequence,bytes32 info,bytes32 read)',
 'event AtomicTrade(bytes32 indexed scope,bytes32 indexed id,bytes32 prices)',
 'event Swap(bytes32 indexed id,address indexed trader,bool buy,uint128 size,(uint128 input,uint128 output,uint128 fee,uint128 price,int256 exposure,uint256 version) quote)',
 'event Capital(address indexed token,uint256 indexed revision,(uint128 reserves,uint128 committed,uint128 hedge,uint128 fees) balances)',
 'event Transfer(address indexed from,address indexed to,uint256 value)',
 'event Approval(address indexed owner,address indexed spender,uint256 value)',
 'function allowance(address,address) view returns(uint256)',
 'function approve(address,uint256) returns(bool)'
]
module.exports={abi:new E.Interface(fragments),fragments,order,observation,pair,market,prices}
