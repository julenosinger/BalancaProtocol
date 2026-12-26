'use strict'
// workerd calls into an isolated Anvil transport. Market samples alone use
// the disposable source fixture. Real plan, chain state, journals and seals.
const {Miniflare}=require('miniflare')
const fs=require('node:fs'),path=require('node:path')
const E=require('../../vault/node_modules/ethers')
const {build}=require('../../vault/node_modules/esbuild')
const {copy}=require('../v5/quorum23.cjs')
const roles=['witness','reconciler','reporter','verifier']
async function lanes(x,client){
 const {p,people}=x,network=p.network,continuous=true
 const reads=[]
 const state=require('../v5/state23.cjs').state
 const direct=(method,params)=>client.send(method,params)
 const read=async req=>{
  try{
   const {trader,number}=await req.json()
   if(number)return Response.json(await direct('eth_getBlockByNumber',[number,false]))
   const started=Date.now(),s=await state(p,{direct},trader)
   reads.push(Date.now()-started)
   return Response.json(copy(s))
  }catch(e){
   console.log('READ',e.shortMessage||e.message.slice(0,120))
   return new Response(null,{status:503})
  }
 }
 const cp={height:1,hash:E.id('local checkpoint')}
 const ctrl='coordinator',ctx={chain:p.chain,planHash:p.planHash}
 const workers=await Promise.all([...roles,ctrl].map(async k=>{
  const data=k===ctrl?null:await x.inputs[k].ownRead()
  const code=await build({stdin:{contents:`
   import {env} from 'cloudflare:workers'
   const M=require('./manual234a.cjs'),S=require('./state23.cjs'),P=require('./private23.cjs')
   const O=require('./operations232.cjs'),make=O.roleService
   O.roleService=args=>{
    const target={...make(args)}
    for(const name of ['observe','seal']){
     const invoke=target[name].bind(target)
     target[name]=async value=>{
      const start=Date.now()
      try{return await invoke(value)}
      finally{console.log('ROLE239',ROLE23,name,Date.now()-start)}
     }
    }
    return Object.freeze(target)
   }
   const lab=async params=>{
    const r=await env.LAB.fetch('https://lab.invalid/',{method:'POST',body:JSON.stringify(params)})
    if(!r.ok)throw Error('LAB_STATE')
    return r.json()
   }
   M.state=async(p,cp,trader)=>{
    const s=await lab({trader})
    for(const key of ['sequence','revision','nonce','economicExposure'])s[key]=BigInt(s[key])
    return s
   }
   P.anchors=async(io,plan,block)=>(await lab({number:block.number})).hash===block.hash
   S.collect=async()=>{
    const started=Date.now(),x=${JSON.stringify(copy(data))},t=x.t,n=Date.now()-1000
    t.started=t.account.time=t.external.time=t.context.received=t.book.time=t.orders.at=x.c.end=n
    t.external.height='0x'+n.toString(16)
    t.external.hash='0x'+n.toString(16).padStart(64,'0')
    return x
   }
   export {${k===ctrl?'V5Coordinator':'V5Operational'}} from './service232.mjs'
   export default {fetch(){return new Response(null,{status:404})}}
  `,resolveDir:path.resolve(__dirname,'../v5')},bundle:true,platform:'browser',format:'esm',target:'es2022',
   write:false,minify:true,external:['cloudflare:workers'],alias:{ethers:path.resolve(__dirname,'../readonly-ethers.mjs')},
   define:{CONTINUOUS235A:JSON.stringify(continuous),MANUAL234A:JSON.stringify(cp),PUBLIC23:JSON.stringify(p),ROLE23:JSON.stringify(k),VERIFIED_MAINNET:'null'}})
  const legacy=network==='testnet'&&['witness','reconciler'].includes(k)
  const flags={ENVIRONMENT:legacy?'elysium-testnet-dry-run':network,CHAIN_ID:String(p.chain),AUTOMATION_ENABLED:'false',MAX_DAILY_WRITES:'0',AUTO_HEDGE_ENABLED:'false',DRY_RUN:'true'}
  if(k!==ctrl)flags[k.toUpperCase()+'_PRIVATE_KEY']=people[k].privateKey
  return {name:k,modules:true,script:code.outputFiles[0].text,compatibilityDate:'2026-07-30',bindings:flags,d1Databases:{DB:'isolated'},
   serviceBindings:{LAB:read,...(k===ctrl?Object.fromEntries(roles.map(role=>['V5_'+role.toUpperCase(),{name:role,entrypoint:'V5Operational'}])):{})},
   outboundService:()=>{throw Error('UNEXPECTED_IO')}}
 }))
 const mf=new Miniflare({workers:[{name:'consumer',modules:true,compatibilityDate:'2026-07-30',
  script:"export default {async fetch(req,e){const {k,v}=await req.json();return Response.json(await e.C[k](v))}}",
  serviceBindings:{C:{name:ctrl,entrypoint:'V5Coordinator'}}},...workers]})
 const call=async(k,v)=>(await mf.dispatchFetch('https://private.invalid/',{method:'POST',body:JSON.stringify({k,v})})).json()
 try{
  const db=await mf.getD1Database('DB',ctrl)
  for(const file of ['activation21/storage','v5/pilot-store23','v5/leases232','v5/public235'])
   for(const sql of fs.readFileSync(path.resolve(__dirname,'..',file+'.sql'),'utf8').split(';'))if(sql.trim())await db.prepare(sql).run()
  await db.prepare('INSERT INTO release21(singleton,chain) VALUES(1,?)').bind(p.chain).run()
  if(continuous){
   for(const sql of fs.readFileSync(path.resolve(__dirname,'../v5/continuous235a.sql'),'utf8').split(';'))if(sql.trim())await db.prepare(sql).run()
   await db.prepare('INSERT INTO v5_public_service VALUES(?,?,?,1,1,1)').bind(p.planHash,p.chain,cp.hash).run()

   const h=await call('health')
   if(!h.ready||!h.marketPolicy?.enabled)throw Error('LOCAL_QUORUM')
   const proof=async ({chain,planHash,...q})=>{
    const response=await call('quote',{chain,planHash,intent:{...q,purpose:'SWAP_ATOMIC'},publicGrant:h.marketPolicy.id})
    if(response.error)console.warn('LANE',response.error,response.stage,response.role)
    return {...response,publicGrant:h.marketPolicy.id}
   }
   return {proof,reads,close:()=>mf.dispose()}
  }
 }catch(e){await mf.dispose();throw e}
}
module.exports={lanes}
