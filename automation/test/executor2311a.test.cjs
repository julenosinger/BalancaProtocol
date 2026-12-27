'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const {mkdtempSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {coverage,reconcile,schedule}=require('../live2311/ledger2311a.cjs')
const {envelope,exclusive,activate,terms,attach}=require('../live2311/executor2311a.cjs')
const stage=require('../live2311/stage-executor.cjs')
const {cap,unwrap,recycle}=require('../live2311/cost-policy.cjs')
const c=require('../live239/release.json')
const sales=[
 [false,1013317,'686034474000000',501000000],[true,771107,'54460',501000000],[true,751007,'53900',501000000],
 [false,730447,'684608283000000',501000000],[false,670020,'684608283000000',501300000],[true,676978,'53900',501100000],
 [null,47898,'1370642757000000',501000000]]
const h=i=>'0x'+i.toString(16).padStart(64,'0')
const rows=sales.map(([buy,gas,fee,price],nonce)=>({confirmed:true,hash:h(nonce+1),block:100+nonce,blockHash:h(nonce+100),
 nonce,gas:String(gas),cost:String(BigInt(gas)*BigInt(price)),...(buy==null?{kind:'unwrap',amount:fee}:{kind:'settle',fee,buy})}))
const balance={native:'3035326279200000',whype:'684608283000000',usdc:'162260',nonce:'7'}

const ledger=()=>reconcile(rows,balance,'7')
test('2311A historical seven nonce accounting charges the unwrap once',()=>{
 const l=ledger()
 assert.equal(l.converted,1370642757000000n)
 assert.equal(l.overhead,23996898000000n)
 assert.equal(l.total,2335316477800000n)
 assert.equal(l.slots[0].cost,1233503688000000n)
 assert.equal(l.slots[1].cost,1101812789800000n)
 assert.equal(l.shortfall,157740n)
 assert.equal(l.afterReserve,2n)
 assert.equal(l.capacity,4n)
 assert.equal(l.native,4000000000000000n+l.converted-l.total)
})
test('2311A replay, orphan, incomplete history, duplicate fee, donated tokens and nonce gap fail closed',()=>{
 for(const patch of [{confirmed:false},{nonce:7},{hash:rows[1].hash},{blockHash:h(0)},{kind:'approve'},{kind:'unknown'},
  {amount:'1370642757000001'},{cost:'23996898000001'},{gas:'100001'}])
  assert.throws(()=>reconcile([...rows.slice(0,-1),{...rows.at(-1),...patch}],balance,'7'))
 for(const patch of [{whype:'684608283000001'},{native:'3035326279200001'},{nonce:'6'},{usdc:'162261'}])
  assert.throws(()=>reconcile(rows,{...balance,...patch},'7'))
 assert.throws(()=>reconcile(rows,balance,'8'),/NONCE/)
})
test('2311A per-direction coverage, gas decrease and re-review',()=>{
 const l=ledger(),q=schedule(l,500000000n)
 assert.deepEqual(q.executorFees,['607191500000000','45016'])
 assert.deepEqual(q.units,['1094383','832796'])
 assert.equal(q.price,'500000000')
 const down=schedule(l,450000000n),up=schedule(l,505000000n)
 for(const [k,x] of q.executorFees.entries()){
  assert(BigInt(down.executorFees[k])<BigInt(x)&&BigInt(up.executorFees[k])>BigInt(x))
  const exact=coverage(l,!!k,BigInt(q.units[k])*500000000n,cap)
  assert.equal(exact.required,BigInt(x))
  assert(exact.required>=exact.stress)
 }
 assert.throws(()=>schedule(l,507000001n),/GAS_PRICE/)
 assert.throws(()=>schedule({...l,native:cap+recycle+unwrap-1n},500000000n),/NO_NATIVE_COVERAGE/)
 assert.throws(()=>coverage(l,true,cap,cap+1n),/GAS_CAP/)
})
test('2311A USDC conversion follows approval, buy, burn and excludes intermediate inventory',()=>{
 const history=structuredClone(rows)
 const push=(x,gas)=>history.push({nonce:history.length,block:200+history.length,hash:h(history.length+50),
  blockHash:h(history.length+200),confirmed:true,cost:String(BigInt(gas)*500000000n),gas:String(gas),...x})
 for(let k=0;k<3;k++)push({buy:true,kind:'settle',fee:'53900'},650000)
 push({kind:'approve',amount:'320000'},50000)
 let account={nonce:'11',whype:balance.whype,usdc:'323960',native:String(BigInt(balance.native)-1000000000000000n)}
 assert.throws(()=>schedule(reconcile(history,account,'11'),500000000n),/RECYCLE_PENDING/)
 push({kind:'batch',fee:'0',buy:true,received:'3800000000000000',spent:'320000'},750000)
 account={nonce:'12',whype:String(BigInt(account.whype)+3800000000000000n),usdc:'3960',native:String(BigInt(account.native)-375000000000000n)}
 assert.throws(()=>schedule(reconcile(history,account,'12'),500000000n),/RECYCLE_PENDING/)
 push({kind:'unwrap',amount:'3800000000000000'},50000)
 const settled=reconcile(history,{...account,nonce:'13',whype:balance.whype,native:String(BigInt(account.native)+3775000000000000n)},'13')
 assert.equal(settled.slots[1].fees,0n)
 assert.equal(settled.slots[1].cost,0n)
 assert.equal(settled.usdc,3960n)
 assert.equal(settled.slots[0].cost,ledger().slots[0].cost)
})
test('2311A one persistent queue reservation survives reopening through finality',()=>{
 const dir=mkdtempSync(join(tmpdir(),'reserve2311a-')),file=join(dir,'q.sqlite')
 let db=new DatabaseSync(file)
 const one=q=>db.prepare(q).get()
 try{
  db.exec('CREATE TABLE queue(id TEXT,stage TEXT);CREATE TABLE journal(k TEXT,body TEXT)')
  exclusive(one)
  db.exec("INSERT INTO queue VALUES('a','QUEUED')")
  db.close()
  db=new DatabaseSync(file)
  for(const stage of ['QUEUED','PREPARING','UNCERTAIN','PENDING','INCLUDED']){
   db.prepare('UPDATE queue SET stage=?').run(stage)
   assert.throws(()=>exclusive(one),/GAS_RESERVED/)
  }
  db.exec("UPDATE queue SET stage='FINALIZED'")
  exclusive(one)
  db.prepare('INSERT INTO journal VALUES(?,?)').run('withdraw/7',JSON.stringify({final:false}))
  assert.throws(()=>exclusive(one),/AUX_PENDING/)
 }finally{db.close();rmSync(dir,{recursive:true,force:true})}
})
test('2311A exact production staging refuses drift and is inert without opt-in',()=>{
 assert.throws(()=>stage.patch('wrong executor'),/EXECUTOR_SOURCE_DRIFT/)
 assert.equal(activate({},true),false)
 const opt={AUTHORIZED_2311A:'PROMMX_2311A_SINGLE_LANE_V1'}
 assert.equal(activate(opt,true),true)
 assert.throws(()=>activate(opt,false),/AUTHORIZATION/)
 assert.throws(()=>activate({AUTHORIZED_2311A:'bad'},true),/AUTHORIZATION/)
 assert.equal(new Set(stage.changes.map(x=>x[0])).size,stage.changes.length)
})
const hex=n=>'0x'+BigInt(n).toString(16)
function reader(estimate,base=500000000n){
 return {async send(method,p){
  switch(method){
   case 'eth_chainId':return hex(c.chain)
   case 'eth_getBlockByNumber':return {number:'0x100',hash:h(1),baseFeePerGas:hex(base)}
   case 'eth_gasPrice':return hex(base+200000n)
   case 'eth_maxPriorityFeePerGas':return hex(100000n)
   case 'eth_feeHistory':return {oldestBlock:'0xfc',baseFeePerGas:Array(6).fill(hex(base)),reward:Array(5).fill([hex(150000n)])}
   case 'eth_estimateGas':assert.equal(p[0].value,'0x0');return hex(estimate)
   default:throw Error(method)
  }
 }}
}
test('2311A independent post-proof and pre-send gas review binds the cost and destination',async()=>{
 const tx={from:c.executor,to:c.router,data:'0x12345678',value:0n}
 const a=reader(700000),b=reader(750000)
 const g=await envelope([a,b],tx)
 assert.deepEqual(terms(g),{gasLimit:862500n,maxFeePerGas:500150000n,maxPriorityFeePerGas:150000n})
 assert.equal(g.projected,String(750000n*500150000n))
 assert.equal(g.ceiling,String(862500n*500150000n))
 await envelope([a,b],tx,false,g)
 await assert.rejects(envelope([a,reader(750001)],tx,false,g),/GAS_REVIEW/)
 await assert.rejects(envelope([a,a],tx),/GAS_SCOPE/)
 await assert.rejects(envelope([a,b],{...tx,to:c.amm}),/GAS_SCOPE/)
 await assert.rejects(envelope([a,b],{...tx,to:c.tokens[0]},true),/GAS_CAP/)
})
test('2311A admission reconciles the actual lane shape and rejects a pending same-wallet nonce',async()=>{
 const cache=new Map(),snapshot={gas:BigInt(balance.native),nonce:7,pending:7,amounts:[[BigInt(balance.whype)],[BigInt(balance.usdc)]]}
 const last=rows.at(-1)
 const reader={getTransactionReceipt:async()=>({status:1,from:c.executor,hash:last.hash,blockHash:last.blockHash,index:0,fee:BigInt(last.cost),gasUsed:BigInt(last.gas)}),
  getBlock:async()=>({number:last.block,hash:last.blockHash,transactions:[last.hash]}),
  getTransaction:async()=>({chainId:99901n,hash:last.hash,nonce:last.nonce,from:c.executor,to:c.tokens[0],value:0n})}
 const lane=attach({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),one:()=>null,rpcs:[reader,{...reader}],
  net:{head:async()=>({}),balances:async()=>snapshot,paired:async(rs,fn)=>{const a=await fn(rs[0]);assert.equal(a,await fn(rs[1]));return a}},
  expenses:k=>k==='batch'?[]:[{...last,owner:c.executor,final:true,kind:'withdraw',gasCost:last.cost}],
  recent:()=>rows.slice(0,-1).map(x=>({...x,done:true,gasCost:x.cost,executorFee:x.fee})),time:Date.now,enabled:()=>true})
 const i={buy:true,executorFee:'45016'}
 assert.equal(await lane.precheck(i),7n)
 await assert.rejects(lane.precheck({...i,executorFee:'1'}),/NEW_CONSENT_REQUIRED/)
 snapshot.pending=8
 await assert.rejects(lane.precheck(i),/NONCE/)
})
