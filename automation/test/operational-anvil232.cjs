'use strict'
// Optional extra integration within the existing V4/V5 lab. Real EVM calls under
// a snapshot, disposable signers, synthetic feed and the original ArbFixture.
const assert=require('node:assert/strict'),E=require('../../vault/node_modules/ethers')
const {fixture,art}=require('./operation-fixture232.cjs')
const {generate}=require('../v5/portable232.cjs')
const {aggregate,roleService}=require('../v5/operations232.cjs')
const {state}=require('../v5/state23.cjs')
const A=require('../../vault/atomic232.cjs'),L=require('../../vault/operation-log.cjs')
module.exports=async function check({key,input,people,call,trader,amm,h,anchor,tx}){
 const p=generate(key,input,art,'120000000')
 const checkpoint=await call('evm_snapshot')
 const mc=require('../group.cjs')
 const code=JSON.parse(require('fs').readFileSync(process.env.V5_MULTICALL,'utf8')).code
 assert.equal(E.keccak256(code),mc.codeHash)
 await call('anvil_setCode',[mc.address,code])
 const receipts=[]
 try{
  for(const mode of ['buy','sell','reconcile','publicBuy','publicSell']){
   await new Promise(r=>setTimeout(r,3400))
   await call('evm_mine')
   const st=await state(p,{direct:call},trader)
   const buy=mode==='buy'||mode==='publicBuy',publicTrading=mode.startsWith('public')
   const b={...st.block,number:'0x29',parentHash:anchor}
   const policy=mode==='reconcile'?{purpose:'RECONCILE_ATOMIC',size:'0',max_in:'0',min_out:'0'}:{}
   const x=await fixture({p,people,trader,buy,publicTrading,now:+b.timestamp*1000-1550,policy,state:{...st,block:b},
    edit:(r,k)=>{const n=Number(st.sequence)*2+(k==='witness'?70:72)
     r.t.external.height=E.toQuantity(n);r.t.external.hash=E.id('test source '+n)}})
   if(publicTrading){
    const {db,d1,args,inputs,clock}=x
    for(const file of ['activation21/storage','v5/continuous235a'])
     db.exec(require('node:fs').readFileSync(__dirname+'/../'+file+'.sql','utf8'))
    db.prepare('INSERT INTO release21(singleton,chain) VALUES(1,?)').run(p.chain)
    db.prepare('INSERT INTO v5_public_service VALUES(?,?,?,1,1,1)').run(p.planHash,p.chain,anchor)
    const desk=require('../v5/continuous235a.cjs').desk(d1,p,{hash:anchor,height:1},clock)
    const intent={purpose:'SWAP_ATOMIC',publicGrant:(await desk.status()).id,trader,buy,size:x.row.size,
     nonce:String(st.nonce),sequence:String(st.sequence+1n),revision:String(st.revision)}
    args.permit=(await desk.permit(intent)).v
    args.save=require('../v5/challenge232.cjs').journal(d1,p,args.permit,clock).save
    for(const role of Object.keys(args.services))args.services[role]=roleService({...inputs[role],publicDesk:desk})
    assert.notEqual(trader,people.treasury.address)
    assert.equal(db.prepare('SELECT count(*) AS n FROM v5_grant').get().n,0)
   }
   const z=await aggregate(x.args)
   let r
   if(mode==='reconcile'){
    const data=amm.interface.encodeFunctionData('reconcileAtomic',[z.order,z.pair,...z.signatures])
    await call('eth_call',[{from:trader,to:p.amm,data},'latest'])
    r=await tx(trader,p.amm,data)
   }else{
    const s={...st,c:{chain:p.chain},plan:p,b:{tag:st.block.number},
     raw:async(m,args)=>m==='eth_getBlockByNumber'&&args[0]===b.number?b:call(m,args),call,
     a:{address:p.amm,iface:amm.interface,read:async(name,args)=>[await amm[name](...args)]},
     h:{address:p.mandate},base:{...st.baseLedger,token:p.tokens[0],symbol:'WHYPE',dp:18},
     quote:{...st.quote,token:p.tokens[1],symbol:'USDC',dp:6}}
    const q=await A.trade(s,trader,buy,BigInt(z.order.size),z,x.clock)
    assert(q.w.balance>=q.required&&q.w.allowance>=q.required)
    const id=await call('eth_call',[q.tx,'latest'])
    r=await tx(trader,p.amm,q.tx.data)
    const row={kind:q.kind,tx:q.tx,amm:p.amm,atomic:{...q.atomic,id},revision:String(st.revision),hash:r.hash}
    assert(L.event(row,r.receipt))
    const sent=await call('eth_getTransactionByHash',[r.hash])
    const verified=await L.receipt(call,{...row,nonce:sent.nonce,chain:p.chain})
    assert(verified.included&&!verified.reverted)
    assert.equal(verified.settlement.tokens.length,2)
    assert.equal(BigInt(verified.settlement.sequence),st.sequence+1n)
    assert.equal(BigInt(verified.settlement.revision),st.revision+6n)
    assert(!L.event(row,{...r.receipt,logs:r.receipt.logs.slice(0,-1)}))
    await assert.rejects(call('eth_call',[q.tx,'latest']))
   }
   assert.equal(await h.sequence(),st.sequence+1n)
   assert.equal(await amm.nonces(trader),st.nonce+1n)
   receipts.push({mode,gas:r.gas,signatures:z.signatures.length,hash:r.hash,sequence:st.sequence+1n})
  }
 }finally{assert(await call('evm_revert',[checkpoint]))}
 return receipts
}
