'use strict'
// Read only. This probe never reads a wallet, supplies a sender or obtains a signature.
// A working ERC-20 call is a positive control, not evidence of EL1Read support.
const assert = require('node:assert/strict')
const {setTimeout: wait} = require('node:timers/promises')
const {keccak256, id, toBeHex} = require('../../vault/node_modules/ethers')
const cfg = require('../../automation/live239/release.json')
const {records} = require('../../reports/prommx-2312/FINALIZED-SAMPLE.json')
const at = '0x20a14ec'
const anchor = '0x3483701688f6f7bd3a2514fdf426e04c7f5166d0f8912478f443233008cd489a'
const origins = ['https://elysium-rpc.publicnode.com','https://rpc.elysium.kinetiq.xyz','https://elysium.drpc.org']
const methods = new Set(['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getTransactionCount'])
const fail = code => {throw Error(code)}
function pause(header, now) {
  if (header === null) return 1500
  if (/^[0-9]+$/.test(header)) return Number(header)*1000
  const t = Date.parse(header)
  return Number.isFinite(t) ? Math.max(0,t-now) : 1500
}
function client(url) {
  assert(origins.includes(url))
  let sequence=0, until=0
  return async function rpc(method,params) {
    assert(methods.has(method))
    const key = ++sequence
    const body = JSON.stringify({method,params,id:key,jsonrpc:'2.0'})
    for(let i=0;i<2;i++){
      const delay = until-Date.now()
      if(delay>10000) fail('BACKOFF')
      await wait(Math.max(350,delay))
      const res = await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body,
        redirect:'error',signal:AbortSignal.timeout(9000)})
      const retry = pause(res.headers.get('retry-after'), Date.now())
      until = Date.now()+Math.max(350,retry)+Math.floor(Math.random()*250)
      if([409,429,503].includes(res.status)&&i===0&&retry<=9500){
        await res.body?.cancel()
        continue
      }
      if(!res.ok) fail('HTTP_'+res.status)
      const r=await res.json()
      if(r.jsonrpc!=='2.0'||r.id!==key) fail('WIRE')
      if(r.error){
        if([-32005,429].includes(r.error.code)&&i===0&&retry<=9500)continue
        fail('RPC_'+Number(r.error.code))
      }
      if(r.result==null)fail('MISSING')
      until=Date.now()+350
      return r.result
    }
    fail('THROTTLED')
  }
}
const probes = [
 ['status',0xe15,id('status()').slice(0,10),8],
 ['height',0x809,'0x',1],
 ['oracle',0x807,toBeHex(159,32),1],
 ['bbo',0x80e,toBeHex(159,32),2],
 ['precision',0x8f1,toBeHex(159,32),4],
 ['perpAsset',0x80a,toBeHex(159,32),8]
]
function shape(value,n){
  if(value==='0x')return 'EMPTY'
  return typeof value==='string'&&/^0x[0-9a-f]+$/i.test(value)&&value.length===2+n*64 ? 'REQUIRES_DECODING':'MALFORMED'
}
const reason = e => /^(?:RPC_-?\d+|HTTP_\d+|[A-Z_]+)$/.test(e.message)?e.message:'CHECK_FAILED'
async function observe(url){
  const rpc=client(url)
  const out={host:new URL(url).hostname,control:false,extensions:{},receipts:0,consistent:false}
  try{
    const guard=async()=>{
      if(BigInt(await rpc('eth_chainId',[]))!==99901n)fail('CHAIN')
      const h=await rpc('eth_getBlockByNumber',[at,false])
      if(h.hash!==anchor||h.number!==at)fail('ANCHOR')
      return [h.hash,h.parentHash,h.timestamp,h.baseFeePerGas]
    }
    const head=await guard()
    const call=(to,data)=>rpc('eth_call',[{to,data},at])
    for(const [i,t] of cfg.tokens.entries()){
      const ret=await call(t,'0x313ce567')
      if(ret!==toBeHex([18,6][i],32))fail('DECIMALS')
    }
    out.control=true
    for(const [name,to,data,n] of probes) {
      out.extensions[name]=shape(await call(toBeHex(to,20),data),n)
    }
    for(const [address,digest] of [
      ...cfg.tokens.map((t,i)=>[t,cfg.tokensHash[i]]),[cfg.amm,cfg.expected.amm],
      [cfg.mandate,cfg.expected.mandate],[cfg.router,cfg.codeHash],[cfg.implementation,cfg.implementationHash]
    ]){
      if(keccak256(await rpc('eth_getCode',[address,at]))!==digest)fail('CODE')
    }
    out.codeMatches=6
    if(records.length!==12)fail('PREFIX')
    for(const record of records) {
      const r=await rpc('eth_getTransactionReceipt',[record.hash])
      if(r.transactionHash!==record.hash||r.blockHash!==record.blockHash||BigInt(r.status)!==1n||
        BigInt(r.blockNumber)!==BigInt(record.block)||BigInt(r.gasUsed)!==BigInt(record.gas)||
        BigInt(r.effectiveGasPrice)*BigInt(r.gasUsed)!==BigInt(record.cost))fail('RECEIPT')
      ++out.receipts
    }
    assert.deepEqual(await guard(),head)
    out.consistent=true
  }catch(e){out.stop=reason(e)}
  return out
}
async function main(){
  assert.equal(pause('12',0),12000)
  assert.equal(pause('Thu, 01 Jan 1970 00:00:06 GMT',500),5500)
  assert.equal(shape('0x',1),'EMPTY')
  assert.equal(shape('0x00',1),'MALFORMED')
  assert.equal(shape(toBeHex(0,32),1),'REQUIRES_DECODING')
  const rows=[]
  for(const url of origins){
    const row=await observe(url)
    console.log(JSON.stringify(row))
    rows.push(row)
    if(rows.filter(x=>x.consistent).length===2)break
  }
  const good=rows.filter(x=>x.consistent)
  const pair=good.length===2&&JSON.stringify(good[0].extensions)===JSON.stringify(good[1].extensions)
  console.log(JSON.stringify({chain:99901,block:Number(at),anchor,transportPair:pair,
    scope:'RPC_SHAPE_AND_12_HISTORICAL_RECEIPTS_ONLY',marketVerified:false,activationAllowed:false}))
  if(!pair)process.exitCode=1
}
module.exports={client,reason,origins}
if(require.main===module)main().catch(e=>{console.log(reason(e));process.exitCode=1})
