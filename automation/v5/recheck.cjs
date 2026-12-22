'use strict'
// Complete a preview sample from an independent network path when the shared
// edge is rate-limited. Same Elysium origin is still ONE provider, never quorum.
const F=require('./finality.cjs'),P=require('./pool.cjs'),{config,post}=require('../../balances/common')
const pinned={
 testnet:'0xdb5bcc9670894828a60a00148f8c488ec4e636d7626949bbc5aa53890322d15e',
 mainnet:'0x49a711bac2f3eba1ac592c2c2b7949bb322b2c3833a2c97fdd9be3758c7f8705'
}
function reader(key,{request=fetch,transport=post,clock=Date.now}={}){
 F.check(['testnet','mainnet'].includes(key),'WRONG_CHAIN')
 const {chain,elysium}=config[key],tx=pinned[key]
 const pool=P.createPool({chain,clock,capacity:16,timeout:14500,spacing:30000})
 const endpoint='https://balanca-automation-preview.julenosinger.workers.dev/api/atomic?network='+key
 const providers=[{name:'preview'},{name:'direct',batch:P.rpcTransport(elysium,transport)}]
 return async()=>{
  let edge
  const r=await pool.run(key,providers,async(send,name,signal)=>{
   if(name==='preview'){
    const res=await request(endpoint,{redirect:'error',credentials:'omit',cache:'no-store',signal})
    F.check(res.ok,'UNAVAILABLE')
    const a=await res.json(),v=a.observation
    F.check(a.chain===chain&&a.hash===tx&&a.network===key&&a.version==='2.2'&&a.writes===0&&a.maySign===false&&
     v?.chain===chain,'WRONG_SCOPE')
    edge={at:v.at,scope:v.scope,reasons:a.attempts.map(x=>x.reason)}
    F.fresh(v.head,clock())
    F.check(!a.historical&&v.provider==='Elysium'&&v.scope==='SINGLE_RPC_SAMPLE'&&v.receipt?.canonical&&
     !v.receipt.quarantine&&F.hash(v.receipt.inclusion.hash),'INCOMPLETE')
    return {chain,tx,at:v.at,receipt:v.receipt,head:v.head,finalized:v.finalized}
   }
   const journal=F.start(chain,tx,null,'Elysium')
   const v=await F.readView(journal,send)
   const at=clock(),j=F.advance(journal,v,at)
   F.check(j.canonical&&!j.quarantine,'RECOVERY_REQUIRED')
   const header=h=>h&&({number:h.number,hash:h.hash,timestamp:h.timestamp})
   return {chain,tx,at,receipt:j,head:header(v.latest),safe:header(v.safe),finalized:header(v.finalized)}
  })
  return {...r,edge,writes:0,maySign:false,quorum:false}
 }
}
if(require.main===module)reader(process.argv[2])().then(r=>{console.log(JSON.stringify(r));if(!r.value)process.exitCode=1})
module.exports={reader,pinned}
