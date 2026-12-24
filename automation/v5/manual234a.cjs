'use strict'
// These RPC methods have no automatic transaction transport. Only the signed
// one-shot capability can authorize proof collection, even inside the account.
const {check,hash,fresh}=require('./finality.cjs')
const {access}=require('./access234a.cjs')
const {roles}=require('./mandate234a.cjs')
const {getAddress,computeAddress,id}=require('./typed-ethers23.mjs')
const guard=require('../activation21/guards.cjs')
const S=require('./state23.cjs'),C=require('../chain.cjs')
const {anchor}=require('./anchor233.cjs')
const {profiles}=require('../networks.cjs')
const readers=require('../../multi/reads.js')
const all=roles('SWAP_ATOMIC').slice(1)
function lane(env,p,k,cp){
 // Two pre-existing V4 lanes have a distinct Testnet label. Preserve their
 // bindings and locks. Never interpret the alias on another chain or role.
 const legacy=p.chain===99801&&p.network==='testnet'&&['witness','reconciler'].includes(k)&&
  env.ENVIRONMENT==='elysium-testnet-dry-run'
 check((all.includes(k)||k==='coordinator')&&p.schema==='balanca.atomic/5'&&
  p.chain===guard.locked(legacy?{...env,ENVIRONMENT:'testnet'}:env,p.network,k)&&env.DB&&hash(cp.hash)&&cp.height>0,'DENIED')
 check(new Set(Object.values(p.roles).map(getAddress)).size===9,'ROLE_ISOLATION')
 const identity=k==='coordinator'?null:guard.checkIdentity(env[k.toUpperCase()+'_PRIVATE_KEY'],k,p.roles,p.roles[k],computeAddress)
 const store=access(env.DB,p,cp,k)
 return {store,identity}
}
function fingerprint(p,k){
 return id(['Balanca.Atomic','5',p.chain,p.proofs,p.amm,p.mandate,p.planHash,k,p.roles[k]].join('/'))
}
async function probe(env,p,k,cp){
 const {identity,store}=lane(env,p,k,cp)
 const {generation,epoch,active,grant}=await store.status()
 return {role:k,chain:p.chain,domain:fingerprint(p,k),generation,epoch,active,grant,identity}
}
async function health(env,p,cp,list=all){
 const {store}=lane(env,p,'coordinator',cp)
 const [status,...checks]=await Promise.all([store.status(),...list.map(async k=>{
  try{return await env['V5_'+k.toUpperCase()].probe()}catch{return null}
 })])
 const members=checks.map((x,i)=>{
  const k=list[i],verified=x?.role===k&&x.chain===p.chain&&x.domain===fingerprint(p,k)&&
   x.epoch===status.epoch&&x.generation===status.generation&&x.active===status.active&&x.grant===status.grant
  return {role:k,connected:verified,match:verified&&x.identity==='MATCH'}
 })
 return {...status,chain:p.chain,planHash:p.planHash,members,ready:members.every(x=>x.match),
  mode:'TREASURY_PERMIT',operator:false,automatic:false,broadcast:false}
}
// Fixed origins, never chosen by a request. Verify the entire tagged state with
// one RPC and independently pin the head and finalized deployment on the other.
function direct(p,alternate,signal,drpc=false){
 const net=profiles[p.network].network
 check(!drpc||(!alternate&&p.network==='mainnet'&&p.chain===99901),'RPC_DENIED')
 const url=drpc?'https://elysium.drpc.org':alternate&&p.network==='mainnet'?'https://elysium-rpc.publicnode.com':net.rpcURL
 const send=async(target,body)=>{
  const rows=[].concat(body)
  check(!drpc||rows.length<=3&&rows.every(q=>q.method==='eth_chainId'||q.method==='eth_getBlockByNumber'&&q.params[1]===false),'RPC_DENIED')
  check(target===net.rpcURL&&rows.every(q=>/^eth_(chainId|getBlockByNumber|getCode|call)$/.test(q.method)),'RPC_DENIED')
  const r=await fetch(url,{method:'POST',redirect:'manual',credentials:'omit',signal,headers:{'content-type':'application/json'},body:JSON.stringify(body)})
  check(!r.redirected&&(r.status<300||r.status>=400),'RPC_REDIRECT')
  if(!r.ok)throw Object.assign(Error('RPC_UNAVAILABLE'),{status:r.status})
  const data=await r.text()
  check(data.length<800000,'RESPONSE_TOO_LARGE')
  return JSON.parse(data)
 }
 // Separate quota-heavy headers on Kinetiq. Pin requests on each origin
 // are grouped; no fallback may turn the same origin into two witnesses.
 // On a single-origin network the primary is still Kinetiq. Applying the
 // PublicNode transport here would send consecutive header batches unpaced.
 const transport=url!==net.rpcURL?send:C.paced(send,signal,Date.now,undefined,null,net.rpcURL)
 // PublicNode accepts the pool's five-call envelopes. Keep one in flight
 // at a time. On quota pressure the shared scheduler backs off to >=1100 ms
 // and retries only failed reads. Other origins stay capped at three.
 const bulk=alternate&&p.network==='mainnet'
 const pool=readers.create(transport,{capacity:1,spacing:bulk?125:550,timeout:6500})(net,signal,'verify')
 const read=bulk?pool:C.bounded(pool,signal)
 return async(method,args=[])=>{
  try{return await read(method,args)}catch(e){
   const kind=method==='eth_getBlockByNumber'?(args[0]==='finalized'?'FINALITY':'BLOCK'):
    ({eth_chainId:'CHAIN',eth_getCode:'CODE',eth_call:'CALL'})[method]
   if(drpc){
    // Failover can only retry an unavailable transport or an explicit rate limit.
    // A valid response with the wrong header or a malformed proof is terminal.
    if(e.temporary&&([408,429,500,502,503,504,-32005,-32017,-32016].includes(e.status)||
      /network or cors|timed out|RPC_UNAVAILABLE|Cooldown/i.test(e.message)))throw Error('SECONDARY_TRANSPORT')
    throw e
   }
   if(e.temporary&&kind&&!String(e.message).includes('RPC_REDIRECT')){
    const reason=[429,-32005,-32017].includes(e.status)?'THROTTLED':signal.aborted?'TIMEOUT':'UNAVAILABLE'
    throw Error(['RPC',bulk?'PUBLICNODE':'KINETIQ',kind,reason].join('_'))
   }
   throw e
  }
 }
}
async function state(p,cp,trader,publicSwap=false){
 // Cancel the sibling branch immediately on a failed checkpoint. In-flight
 // reads and cooldown queues cannot escape the owning verification.
 // Reserve transport time for Testnet's paced batches. The independent
 // wall-clock age limit in fresh(), proof TTL and order expiry are unchanged.
 const life=new AbortController(),signal=AbortSignal.any([life.signal,AbortSignal.timeout(p.network==='testnet'?14500:11500)])
 try{return await snapshot(p,cp,trader,signal,publicSwap)}finally{life.abort()}
}
async function snapshot(p,cp,trader,signal,publicSwap){
 const a=direct(p,true,signal)
 const tag='0x'+cp.height.toString(16)
 const pin=async read=>{
  const [chain,block,f]=await Promise.all([read('eth_chainId'),read('eth_getBlockByNumber',[tag,false]),
   read('eth_getBlockByNumber',['finalized',false])])
  check(+chain===p.chain&&block?.hash===cp.hash&&block.number===tag&&hash(f?.hash)&&+f.number>=cp.height,'GENESIS_REORG')
 }
 const primary=S.state(p,{direct:a},trader).then(s=>{
  // A verified pause can only deny a trade. No signing, journal or authorization
  // may proceed until both checkpoints and the ArbSys anchor have passed.
  if(publicSwap&&s.verified&&s.paused)throw Error('MARKET_PAUSED')
  return s
 })
 const corroborate=async drpc=>{
  const b=direct(p,false,signal,drpc)
  const [s]=await Promise.all([primary,pin(b)])
  check(s.verified&&+s.block.number>=cp.height,'WRONG_RELEASE')
  await C.canonical(b,s.block)
 }
 // Only Mainnet has the independent dRPC header adapter. On transport failure
 // verify the entire second path again, including chain and finalized pin.
 // The public Testnet has one Elysium origin. Do not count duplicate requests
 // to that origin as another provider. Re-pin after the state read instead.
 const secondary=p.network==='testnet'?primary.then(async s=>{
  check(s.verified&&+s.block.number>=cp.height,'WRONG_RELEASE')
  await pin(a)
  await C.canonical(a,s.block)
 }):corroborate(true).catch(e=>{
  if(e.message!=='SECONDARY_TRANSPORT')throw e
  return corroborate(false)
 })
 const [s]=await Promise.all([primary,pin(a),secondary,primary.then(x=>anchor(p.network==='testnet'?a:C.bounded(a,signal),p.chain,x.block))])
 fresh(s.block,Date.now())
 return s
}
async function manage(env,p,cp,input,readState=state){
 const {store}=lane(env,p,'coordinator',cp)
 if(input.action==='revoke')return store.revoke(input.data)
 check(input.action==='permit','INVALID_REQUEST')
 return store.issue(input.data,async v=>{
  const required=roles(v.purpose).slice(1)
  const [s,h]=await Promise.all([readState(p,cp,v.trader),health(env,p,cp,required)])
  check(h.ready,'SIGNER_UNAVAILABLE')
  return s
 })
}
function safe(error){
 if(error?.temporary)return 'RPC_UNAVAILABLE'
 const code=error?.message
 if(/^RPC_(PUBLICNODE|KINETIQ)_(FINALITY|BLOCK|CHAIN|CODE|CALL)_(THROTTLED|TIMEOUT|UNAVAILABLE)$/.test(code))return code
 return ['TREASURY_REQUIRED','INVALID_REQUEST','EMERGENCY_STOP','LIQUIDITY','EXPIRED','SCOPE_CHANGED',
  'AUTHORIZATION_CONFLICT','ACTIVATION_CONFLICT','SIGNER_UNAVAILABLE','ORDER_PENDING','MARKET_PAUSED',
  'STATE_CHANGED','NO_ACTIVE_PERMIT','STALE_BLOCK','GENESIS_REORG','RECONCILE_ONLY','SIZE_LIMIT',
  'OWNER_AUTHORIZATION_REQUIRED','STOPPED','STOP_OR_EXPIRED','ROLE_ISOLATION','WRONG_RELEASE','RPC_UNAVAILABLE',
  'BYTECODE_MISMATCH','ROLE_MISMATCH','LIMIT_CHANGED','ARBSYS_FORK'].includes(code)?code:'CHECK_FAILED'
}
module.exports={lane,health,probe,manage,state,direct,safe}
