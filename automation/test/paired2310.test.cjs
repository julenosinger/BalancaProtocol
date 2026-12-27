'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const O=require('../../vault/operations.cjs'),P=require('../../vault/paired2310.cjs')
const c=require('../live239/release.json')
const treasury='0x0000000000000000000000000000000000000001'
const M=(1n<<128n)-1n
function fixture(b=9916521867797520n,q=707633n){
 const v=(reserves,n)=>({reserves,actual:reserves,tracked:reserves,available:reserves,dp:n?6:18,token:c.tokens[n]})
 return {b:{time:Date.now(),tag:'0x20',hash:'0x'+'de'.repeat(32)},c,plan:{},treasury,a:{address:c.amm},base:v(b,0),quote:v(q,1),maxInventory:M,maxGrossExposure:M,minInventory:0n}
}
const funds=(b,q)=>({base:{balance:b,from:treasury,allowance:b},quote:{balance:q,from:treasury,allowance:q}})
test('2310 WHYPE and USDC independent rounding in raw units',()=>{
 const s=fixture(3n,11n)
 a.deepEqual(P.pair(s,'base',1n),{base:1n,quote:4n})
 a.deepEqual(P.pair(s,'quote',1n),{base:1n,quote:1n})
 a.deepEqual(P.pair(s,'quote',11n),{base:3n,quote:11n})
 a.throws(()=>P.pair(fixture(1n,M),'base',2n))
})
test('2310 comma, dot, exact decimals, dust, malformed input',()=>{
 const s=fixture()
 for(const k of ['base','quote']){
  const parse=t=>P.quote(s,{[k]:t},k)
  a.deepEqual(parse('0,001'),parse('0.001'))
  a.equal(parse('0.'+'0'.repeat(P.dp[k]-1)+'1')[k],1n)
  for(const t of ['0','-1','1,0.1','1e-1','','0.'+'0'.repeat(P.dp[k])+'1',String(M)])a.throws(()=>parse(t))
 }
})
test('2310 zero reserves never imply equal weights or a market rate',()=>{
 for(const s of [fixture(0n,1n),fixture(1n,0n),fixture(0n,0n)]){
  a.throws(()=>P.maximum(s,funds(10n,10n)),/EMPTY/)
  a.deepEqual(P.quote(s,{base:'0.0001',quote:'0,042'},'base'),{base:100000000000000n,quote:42000n})
  a.throws(()=>P.quote(s,{base:'0.1',quote:''},'base'))
 }
})
test('2310 bilateral MAX respects wallet, risk, uint128, rounding · 4096 pairs',()=>{
 for(let i=1n;i<=4096n;i++){
  const b=(i**3n)%811n+1n,q=(i*47n)%299n+1n
  const s=fixture(b,q),w=funds(i*18987n%17763n,i*755n%6433n)
  s.maxInventory=b+i*3889n%853n;s.maxGrossExposure=b+i*17n%2299n
  const x=P.maximum(s,w)
  const B=O.maximum(s,'base','deposit',w.base.balance),Q=O.maximum(s,'quote','deposit',w.quote.balance)
  a(x.base<=B&&x.quote<=Q)
  if(B&&Q){
   a(x.base===B||x.quote===Q)
   a(x.base>0n&&x.quote>0n)
   const delta=x.base*q-x.quote*b
   a(delta<q&&delta> -b)
  }else a.equal(x.base+x.quote,0n)
 }
 a.equal(P.maximum(fixture(M-1n,M-1n),funds(100n,100n)).base,1n)
})
test('2310 reserve scope, outage, pause, expiry, withdrawal floor',()=>{
 const s=fixture(9n,8n),w=funds(20n,20n),v={base:4n,quote:3n}
 const check=()=>P.problem(s,w,treasury,v,1)
 a.equal(check(),'')
 s.minInventory=6n;s.base.available=8n
 a.equal(O.maximum(s,'base','withdraw',0n),3n)
 s.quote.available=4n
 a.equal(O.maximum(s,'quote','withdraw',0n),4n)
 s.treasury=c.executor;a.equal(check(),'TREASURY');s.treasury=treasury
 s.paused=true;a.equal(check(),'PAUSED');s.paused=false
 s.quote.actual=7n;a.equal(check(),'DEFICIT');s.quote.actual=8n
 w.base.balance=2n;a.equal(check(),'WHYPE')
 a.equal(P.problem(s,w,treasury,v,2),'')
 w.base.from=c.executor;a.equal(check(),'SCOPE')
 s.b.time-=30001;a.equal(check(),'STALE')
})
test('2310 a different, duplicated or reverted transfer cannot advance the pair',()=>{
 const hash='0x'+'1'.repeat(64),qty=23n,asset=c.tokens[0],data=O.abi.encodeFunctionData('deposit',[asset,qty])
 const tx={to:c.amm,from:treasury,data,value:'0x0'},ticket={...tx,hash,qty,asset,amm:c.amm}
 const row={tx,hash,kind:'deposit',included:true,chain:99901,amm:c.amm,blockHash:'0x'+'a'.repeat(64)}
 a(P.receiptMatches(row,ticket))
 for(const patch of [{chain:99801},{reverted:true},{included:false},{hash:'0x0'},{kind:'approve'},{tx:{...tx,from:c.amm}},{amm:c.executor}]){
  a(!P.receiptMatches({...row,...patch},ticket))
 }
 a(!P.receiptMatches(row,{...ticket,qty:24n}))
 a(!P.receiptMatches(row,null))
})
test('2310 simultaneous wallet reads only coalesce within one pinned scope',async()=>{
 const s=fixture();let calls=0
 s.call=async()=>{calls++;return '0x'+(12).toString(16).padStart(64,'0')}
 const [x,y]=await Promise.all([O.wallet(s,'base',treasury),O.wallet(s,'base',treasury)])
 a.deepEqual(x,y);a.equal(calls,2);x.balance=1n;a.equal(y.balance,12n)
 await O.wallet(s,'base',c.executor);a.equal(calls,4)
 await O.wallet(s,'quote',treasury);a.equal(calls,6)
 await O.wallet({...s},'base',treasury);a.equal(calls,8)
 await a.rejects(P.verify(s,treasury,{from:treasury,amm:c.amm,reserves:'1/1'}),/Reserve change/)
})

for(const kind of ['deposit','withdraw'])test('2310 '+kind+' recovery from lost hash checks exact transfer and capital event',async()=>{
 const L=require('../../vault/operation-log.cjs')
 const qty=1000n,token=c.tokens[0],hash='0x'+'4'.repeat(64),blockHash='0x'+'7'.repeat(64),blockNumber='0x5'
 const data=O.abi.encodeFunctionData(kind,kind==='deposit'?[token,qty]:[token,qty,false])
 const row={chain:c.chain,version:5,kind,nonce:'0x1',revision:'9',amm:c.amm,tx:{to:c.amm,from:treasury,value:'0x0',data},hash:null}
 const tx={...row.tx,hash,input:data,nonce:'0x1',chainId:'0x'+c.chain.toString(16),blockNumber,blockHash}
 const event=(address,log)=>({address,...log,transactionHash:hash,blockHash})
 const parties=kind==='deposit'?[treasury,c.amm]:[c.amm,treasury]
 const cap=event(c.amm,O.abi.encodeEventLog('Capital',[token,10n,[qty,0n,0n,0n]]))
 const paid=event(token,O.wrapper.encodeEventLog('Transfer',[...parties,qty]))
 const receipt={...tx,transactionHash:hash,status:'0x1',logs:[cap,paid]}
 const rpc={eth_chainId:tx.chainId,eth_getTransactionByHash:tx,eth_getTransactionReceipt:receipt,
  eth_getBlockByNumber:{number:blockNumber,hash:blockHash,timestamp:'0x456'}}
 const raw=async k=>rpc[k]
 const result=await L.receipt(raw,row,hash)
 a(result.included&&result.finalized);a.equal(result.reserveTransfer.amount,'1000')
 for(const logs of [[cap],[cap,paid,paid],[cap,event(token,O.wrapper.encodeEventLog('Transfer',[...parties,qty-1n]))]]){
  receipt.logs=logs
  await a.rejects(L.receipt(raw,row,hash),/reserve transfer/)
 }
})
