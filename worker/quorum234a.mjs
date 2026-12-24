// No general signing surface. The private coordinator re-derives the verified
// manifest and checks the Treasury signature for each administrative mutation.
import D from '../automation/v5/failure235.cjs'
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
function market(x){
 if(!x||!Number.isSafeInteger(x.serial)||!Number.isSafeInteger(x.epoch)||typeof x.enabled!=='boolean')return null
 if(x.continuous===true){
  if(!digest(x.id)||x.serial<=0||x.epoch<=0||![x.maxSize,x.roleEpoch].every(v=>typeof v==='string'&&/^[1-9][0-9]{0,77}$/.test(v)))return null
  return {continuous:true,id:x.id,enabled:x.enabled,serial:x.serial,epoch:x.epoch,maxSize:x.maxSize,roleEpoch:x.roleEpoch}
 }
 if(!x.enabled)return {enabled:false,serial:x.serial,epoch:x.epoch}
 if(!digest(x.id)||!Number.isSafeInteger(x.expires)||![x.maxSize,x.firstSequence,x.lastSequence,x.roleEpoch].every(v=>/^[0-9]{1,78}$/.test(v)))return null
 return {enabled:true,serial:x.serial,epoch:x.epoch,id:x.id,expires:x.expires,maxSize:x.maxSize,
  firstSequence:x.firstSequence,lastSequence:x.lastSequence,roleEpoch:x.roleEpoch}
}
export async function inspect(service,p,full=false){
 if(!service)return {error:'QUORUM_NOT_BOUND'}
 try{
  const x=full?await service.check():await service.health()
  if(x?.error)return {error:error(x.error)}
  if(x.chain!==p.chain||x.planHash!==p.planHash||!['TREASURY_PERMIT','CONTINUOUS_PUBLIC'].includes(x.mode)||x.automatic!==false||
     x.broadcast!==false||x.operator!==false||x.members?.length!==4)return {error:'WRONG_RELEASE'}
  const members=roles.map((role,i)=>{
   const member=x.members[i]
   if(member?.role!==role)throw Error()
   return {role,connected:member.connected===true,match:member.match===true}
  })
  const result={...status(x),members,chain:p.chain,planHash:p.planHash,ready:x.ready===true&&members.every(m=>m.match&&m.connected),
   mode:x.mode,automatic:false,broadcast:false,operator:false}
  if(x.marketPolicy)result.marketPolicy=market(x.marketPolicy)
  if((x.mode==='CONTINUOUS_PUBLIC')!==(result.marketPolicy?.continuous===true))return {error:'WRONG_RELEASE'}
  if(x.mode==='CONTINUOUS_PUBLIC')Object.assign(result,{
   automaticProofs:result.ready&&result.marketPolicy.enabled,standalonePermitActive:result.active,
   execution:'TRADER_WALLET',positionUpdate:'IN_SWAP'})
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
 if(u.pathname==='/api/v5/preflight'&&req.method==='POST'&&req.headers.get('Origin')===u.origin&&(!req.body||req.headers.get('content-length')==='0'||req.headers.get('content-length')==='2'&&await req.text()==='{}')){
  try{
   const mode=req.headers.get('X-Observation')||'position'
   if(!['position','buy','sell'].includes(mode))return reply({error:'INVALID_REQUEST'},400)
   const x=await service.preflight(mode)
   if(x.error)return reply({...D.failure(x),elapsed:Number(x.elapsed)},409)
   const fields='input output lanes chain collected prepared elapsed remaining witnessHeight reconcilerHeight revision sequence block position infoMargin readMargin sourceChain'.split(' ')
   if(!digest(x.hash)||x.chain!==p.chain||x.signatures!==0||x.broadcast!==false||
      !fields.every(k=>/^(?:0x[0-9a-f]{1,16}|-?\d{1,48})$/.test(x[k])))throw Error()
   return reply({mode,...Object.fromEntries(fields.map(k=>[k,x[k]])),hash:x.hash,signatures:0,broadcast:false})
  }catch{return reply({error:'QUORUM_UNAVAILABLE'},503)}
 }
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
   !['permit','revoke','openPublic','closePublic','resumePublic'].includes(v.action)||!/^0x[a-f0-9]{130}$/i.test(v.data?.request?.signature||v.data?.signature))throw Error()
  const x=await service.manage(v)
  if(x?.error)return reply({error:error(x.error)},409)
  return reply(['openPublic','closePublic','resumePublic'].includes(v.action)?market(x):status(x))
 }catch{return reply({error:'CHECK_AUTHORIZATION_STATUS'},400)}
}
