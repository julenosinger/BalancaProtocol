// No general signing surface. The private coordinator re-derives the verified
// manifest and checks a short-lived Treasury signature before every mutation.
const allowed=['EMERGENCY_STOP','EXPIRED','TREASURY_REQUIRED','ACTIVATION_CONFLICT','AUTHORIZATION_CONFLICT',
 'LIQUIDITY','SCOPE_CHANGED','ORDER_PENDING','MARKET_PAUSED','SIGNER_UNAVAILABLE','STATE_CHANGED',
 'INVALID_REQUEST','WRONG_RELEASE','STALE_BLOCK','GENESIS_REORG','ROLE_ISOLATION','NO_ACTIVE_PERMIT',
 'RPC_UNAVAILABLE','ROLE_MISMATCH','BYTECODE_MISMATCH','LIMIT_CHANGED','ARBSYS_FORK','SIZE_LIMIT']
const error=e=>allowed.includes(e)||/^RPC_(PUBLICNODE|KINETIQ)_(FINALITY|BLOCK|CHAIN|CODE|CALL)_(THROTTLED|TIMEOUT|UNAVAILABLE)$/.test(e)?e:'CHECK_FAILED'
const reply=(doc,status=200)=>Response.json(doc,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
const roles=['witness','reconciler','reporter','verifier']
const digest=x=>typeof x==='string'&&/^0x[0-9a-f]{64}$/.test(x)
function status(x){
 if(!Number.isSafeInteger(x?.epoch)||x.epoch<=0||!Number.isSafeInteger(x.generation)||x.generation<0||
  typeof x.active!=='boolean'||(x.active&&(!digest(x.grant)||!Number.isSafeInteger(x.expires))))throw Error()
 return {epoch:x.epoch,generation:x.generation,active:x.active,grant:x.active?x.grant:null,expires:x.active?x.expires:null}
}
export async function inspect(service,p,full=false){
 if(!service)return {error:'QUORUM_NOT_BOUND'}
 try{
  const x=full?await service.check():await service.health()
  if(x?.error)return {error:error(x.error)}
  if(x.chain!==p.chain||x.planHash!==p.planHash||x.mode!=='TREASURY_PERMIT'||x.automatic!==false||
     x.broadcast!==false||x.operator!==false||x.members?.length!==4)return {error:'WRONG_RELEASE'}
  const members=roles.map((role,i)=>{
   const member=x.members[i]
   if(member?.role!==role)throw Error()
   return {role,connected:member.connected===true,match:member.match===true}
  })
  const result={...status(x),members,chain:p.chain,planHash:p.planHash,ready:x.ready===true&&members.every(m=>m.match&&m.connected),
   mode:'TREASURY_PERMIT',automatic:false,broadcast:false,operator:false}
  if(full){
   if(x.contract!=='VERIFIED_V5'||typeof x.paused!=='boolean'||!digest(x.blockHash)||!/^0x[0-9a-f]{1,16}$/.test(x.block)||
    !/^0x[0-9a-f]{40}$/i.test(x.operatorAddress)||!/^\d+$/.test(x.sequence)||!/^\d+$/.test(x.revision)||!Number.isSafeInteger(x.checked))throw Error()
   Object.assign(result,{contract:x.contract,block:x.block,blockHash:x.blockHash,paused:x.paused,operatorAddress:x.operatorAddress,
    sequence:x.sequence,revision:x.revision,checked:x.checked})
  }
  return result
 }catch{return {error:'QUORUM_UNAVAILABLE'}}
}
export async function quorum(req,env,pack){
 const u=new URL(req.url),network=/^\?network=(mainnet|testnet)$/.exec(u.search)?.[1]
 if(!network)return reply({error:'INVALID_REQUEST'},400)
 const p=pack.plans[network],service=network==='mainnet'?env.V5_MAINNET:env.V5_TESTNET
 if(!service)return reply({error:'QUORUM_NOT_BOUND'},409)
 const read=u.pathname==='/api/v5/quorum',full=u.pathname==='/api/v5/quorum/check'
 if((read||full)&&req.method==='GET'){
  const r=await inspect(service,p,full)
  return reply(r,r.error?503:200)
 }
 if(req.method!=='POST'||u.pathname!=='/api/v5/permit'||req.headers.get('Origin')!==u.origin||
  req.headers.get('Content-Type')!=='application/json'||!req.body||
  Number(req.headers.get('content-length'))>1800)return reply({error:'REQUEST_DENIED'},403)
 try{
  const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true})
  let raw='',length=0
  for(;;){
   const {value,done}=await reader.read()
   if(done)break
   length+=value.length
   if(length>1800){await reader.cancel();throw Error()}
   raw+=decoder.decode(value,{stream:true})
  }
  raw+=decoder.decode()
  const v=JSON.parse(raw)
  if(Object.keys(v).sort().join()!=='action,chain,data,planHash'||v.chain!==p.chain||v.planHash!==p.planHash||
   !['permit','revoke'].includes(v.action)||!/^0x[a-f0-9]{130}$/i.test(v.data?.request?.signature||v.data?.signature))throw Error()
  const x=await service.manage(v)
  if(x?.error)return reply({error:error(x.error)},409)
  return reply(status(x))
 }catch{return reply({error:'CHECK_AUTHORIZATION_STATUS'},400)}
}
