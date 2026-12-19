const MarketSources=(()=>{
'use strict'
const networks = typeof module==='object'?require('../networks'):Networks
const {decimal} = typeof module==='object'?require('../balances/common'):BalanceData
const SCALE = 10n ** 18n
const TTL = 15000
const assets = new Set(['HYPE','BTC','ETH','SOL'])
function check(ok, reason) {
  if (!ok) throw Error(reason)
}
function scope(env, asset) {
  check(['testnet','mainnet'].includes(env) && assets.has(asset), 'unsupported scope')
  return networks[env]
}

// No public ABI or deployment has passed the verification checklist for either chain.
// Do not accept a caller-supplied address or fall back to HyperEVM / REST.
function el1Read(env, asset) {
  const {chain} = scope(env, asset)
  return {source:'EL1Read', env, chain, asset, address:null, abi:null, value:null,
    status:'unverified', reason:'deployment, ABI, asset IDs and units unconfirmed'}
}
function fresh(time, now) {
  return Number.isSafeInteger(time) && time > 0 && time <= now && now - time < TTL
}
function positive(value) {
  const amount = decimal(value, 18)
  check(amount > 0n, 'non-positive level')
  return amount
}
function parseBook(data, asset, now) {
  check(data?.coin === asset && fresh(data.time, now), 'wrong or stale book')
  check(Array.isArray(data.levels) && data.levels.length === 2, 'invalid sides')
  const [bids, asks] = data.levels.map((rows, side) => {
    check(Array.isArray(rows) && rows.length <= 20, 'invalid depth')
    let previous
    return rows.map(({px,sz}) => {
      const price = positive(px)
      check(!previous || (side ? price > previous : price < previous), 'duplicate or unordered price')
      previous = price
      return {price, size:positive(sz)}
    })
  })
  check(!bids.length || !asks.length || bids[0].price < asks[0].price, 'crossed book')
  return {time:data.time, bids, asks}
}
function parseContext(payload, asset) {
  check(Array.isArray(payload) && payload.length === 2, 'invalid context')
  const [{universe}, values] = payload
  check(Array.isArray(universe) && Array.isArray(values) && universe.length === values.length, 'context length')
  const matches = universe.filter(row => row.name === asset)
  check(matches.length === 1 && !matches[0].isDelisted, 'unknown or duplicate asset')
  const {szDecimals} = matches[0]
  check(Number.isInteger(szDecimals) && szDecimals >= 0 && szDecimals <= 6, 'invalid lot scale')
  const ctx = values[universe.indexOf(matches[0])]
  const issues = []
  function field(key) {
    try {
      return key === 'funding' ? decimal(ctx[key],18,true) : positive(ctx[key])
    } catch {
      issues.push(key)
      return null
    }
  }
  const result = {szDecimals, oracle:field('oraclePx'), mark:field('markPx'), funding:field('funding'), issues}
  check(issues.length < 3, 'empty market context')
  result.index=universe.indexOf(matches[0])
  try{result.openInterest=decimal(ctx.openInterest,18)}catch{result.openInterest=null}
  return result
}

let nextId = 0
async function anchor(post, network, now) {
  // Same ArbSys selectors as networks.js. Batch the reads at one explicit height.
  async function batch(calls) {
    const queries = calls.map(([method,params]) => ({jsonrpc:'2.0', method, params, id:++nextId}))
    const rows = await post(network.rpcURL, queries)
    check(Array.isArray(rows) && rows.length === queries.length, 'invalid RPC batch')
    return queries.map(({id}) => {
      const row = rows.find(r => r.id === id)
      check(row?.jsonrpc === '2.0' && !row.error && row.result != null, 'invalid RPC id or result')
      return row.result
    })
  }
  const [chain, block] = await batch([['eth_chainId',[]],['eth_getBlockByNumber',['latest',false]]])
  const quantity = x => typeof x === 'string' && /^0x[0-9a-f]{1,16}$/i.test(x)
  check(quantity(chain) && BigInt(chain) === BigInt(network.chain), 'wrong RPC chain')
  check(quantity(block.number) && BigInt(block.number)>0n && quantity(block.timestamp) &&
    /^0x[0-9a-f]{64}$/i.test(block.hash) && BigInt(block.hash)!==0n, 'invalid RPC block')
  const time = Number(BigInt(block.timestamp)*1000n)
  check(fresh(time, now()), 'stale RPC block')
  const to = '0x0000000000000000000000000000000000000064'
  const calls = ['0xa3b1b31d','0xd127f54a','0x051038f2'].map(data => ['eth_call',[{to,data},block.number]])
  const [height, chainId, version, pinned] = await batch([...calls,['eth_getBlockByNumber',[block.number,false]]])
  check(pinned.hash === block.hash && pinned.number === block.number && pinned.timestamp === block.timestamp, 'changed block')
  check([height,chainId,version].every(x => typeof x==='string' && /^0x[0-9a-f]{64}$/i.test(x)) &&
    BigInt(height) === BigInt(block.number) && BigInt(chainId) === BigInt(chain) && BigInt(version)>0n, 'ArbSys mismatch')
  return {time, hash:block.hash, height:BigInt(height), version:BigInt(version), to}
}
return {SCALE, TTL, fresh, scope, check, el1Read, parseBook, parseContext, anchor}
})()
if(typeof module==="object")module.exports=MarketSources
