'use strict'
// Passive sampler. With no target, track an existing (non-system) transaction in a new head.
// With a tx argument, recheck the canonical block and both tag hashes. No broadcast clock is invented.
const F=require('./finality.cjs'),P=require('./pool.cjs'),{config,post}=require('../../balances/common')
async function watch(key,hash,count=60,emit=x=>console.log(JSON.stringify(x))){
 const c=config[key]
 F.check(['testnet','mainnet'].includes(key)&&Number.isInteger(count)&&count>=1&&count<=150,'BAD_SAMPLE')
 const raw=P.rpcTransport(c.elysium,post)
 let j=hash?F.start(c.chain,hash,null,'Elysium'):null
 const pool=P.createPool({chain:c.chain,capacity:32,spacing:15000,timeout:13500})
 let finals=0
 for(let i=0;i<count;i++){
  const start=Date.now()
  const r=await pool.run('sample',[{name:'Elysium',batch:raw}],async send=>{
   if(!j){
    const [id,b]=await send([['eth_chainId',[]],['eth_getBlockByNumber',['latest',true]]])
    F.check(+id===c.chain,'WRONG_CHAIN')
    F.fresh(b,Date.now())
    const tx=b.transactions.find(t=>[0,1,2].includes(+t.type)&&t.blockHash===b.hash)
    F.check(tx,'NO_SAMPLE')
    j=F.start(c.chain,tx.hash,null,'Elysium')
    return {chain:c.chain,tx:j.tx,firstInclusionAt:Date.now(),height:+b.number,hash:b.hash}
   }
   const view=await F.readView(j,send)
   const next=F.advance(j,view,Date.now())
   j=next
   const trim=h=>h&&[+h.number,h.hash,+h.timestamp]
   return {chain:c.chain,j,latest:trim(view.latest),safe:trim(view.safe),finalized:trim(view.finalized)}
  })
  emit({start,at:Date.now(),...r})
  finals=j?.settled&&r.value?finals+1:0
  if(j?.quarantine||finals>=3||i+1===count)break
  await new Promise(r=>setTimeout(r,15500))
 }
}
if(require.main===module)watch(process.argv[2],process.argv[3],Number(process.argv[4]||60)).catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={watch}
