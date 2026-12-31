'use strict'
// Scheduling only, confined to unsigned public readers 03 and 06. Preserve
// the original state decoder, bytecode/limit checks, freshness checks, ArbSys
// proof, publisher-independent checkpoint and each post-state revalidation.
// Never cache a reply between invocations or issue an unmetered read.
// Only the unsigned 06 module can use this schedule. With one envelope in
// flight and <=3 members every 505 ms this consumes <=6 of the 8 Testnet
// starts in any rolling second. A separate durable grant is still mandatory
// for every request. The verified state and finality barriers do not change.
function testnetCadence(send,outer,net,now=Date.now,wait=ms=>new Promise(r=>setTimeout(r,ms))){
 if(net.chain!==99801||net.rpcURL!=='https://testnet-rpc.elysium.kinetiq.xyz')throw Error('RPC_DENIED')
 let last=null,slow=false,tail=Promise.resolve()
 return (url,body,signal,timeout)=>{
  const run=tail.then(async()=>{
   const count=Array.isArray(body)?body.length:1
   if(url!==net.rpcURL||count<1||count>3)throw Error('RPC_DENIED')
   let start
   for(;;){
    if(outer.aborted||signal.aborted)throw Error('TIMEOUT')
    start=now()
    if(!Number.isSafeInteger(start)||last!==null&&start<last)throw Error('CLOCK')
    const delay=last===null?0:last+(slow?1050:505)-start
    if(delay<=0)break
    await wait(delay)
   }
   last=start
   try{
    const reply=await send(url,body,signal,timeout)
    // Keep the legacy gap after any provider fault for all remaining
    // attempts. The shared breaker and retry policy may wait longer.
    if([].concat(reply).some(row=>!row||Object.hasOwn(row,'error')))slow=true
    return reply
   }catch(e){slow=true;throw e}
  })
  tail=run.then(()=>{},()=>{})
  return run
 }
}
function schedule({direct,S,C,anchor,check,hash,fresh}){
 return async function snapshot(p,cp,trader,signal,publicSwap){
  const a=direct(p,true,signal)
  const tag='0x'+cp.height.toString(16),test=p.network==='testnet'
  check(p.chain===(test?99801:99901)&&signal&&!signal.aborted,'SCOPE')
  function verifyPin(chain,block,f){
   check(+chain===p.chain&&block?.hash===cp.hash&&block.number===tag&&hash(f?.hash)&&
    +f.number>=cp.height,'GENESIS_REORG')
  }
  async function pin(read){
   verifyPin(...await Promise.all([read('eth_chainId'),read('eth_getBlockByNumber',[tag,false]),
    read('eth_getBlockByNumber',['finalized',false])]))
  }
  function validate(s){
   if(publicSwap&&s.verified&&s.paused)throw Error('MARKET_PAUSED')
   check(s.verified&&+s.block.number>=cp.height,'WRONG_RELEASE')
   return s
  }
  function same(x,b){
   check(x?.number===b.number&&x.hash===b.hash&&x.timestamp===b.timestamp&&
    x.parentHash===b.parentHash&&x.baseFeePerGas===b.baseFeePerGas,'REORG')
   return x
  }
  async function testnet(){
   // All 21 logical reads on one origin. The three-call cap, the
   // original verification order and the final deadline still apply.
   const [b,chain,checkpoint]=await Promise.all([a('eth_getBlockByNumber',['latest',false]),
    a('eth_chainId'),a('eth_getBlockByNumber',[tag,false])])
   check(+chain===p.chain&&hash(b?.hash)&&hash(b.parentHash)&&+b.number>=cp.height,'WRONG_CHAIN')
   check(checkpoint?.hash===cp.hash&&checkpoint.number===tag,'GENESIS_REORG')
   fresh(b,Date.now())
   const jobs=[]
   // The unchanged ArbSys verifier describes its five pinned reads
   // synchronously. Fill free slots only at the three canonical barriers.
   const proof=anchor((method,args)=>new Promise((resolve,reject)=>jobs.push({method,args,resolve,reject})),
    p.chain,b).then(()=>null,error=>error)
   async function probe(){
    const job=jobs.shift()
    check(job,'ARBSYS_PLAN')
    try{job.resolve(await a(job.method,job.args))}
    catch(e){job.reject(e);throw e}
   }
   let heads=0,ids=0,checks=0
   async function read(method,args=[]){
    if(method==='eth_chainId'){check(++ids===1,'PLAN');return chain}
    if(method!=='eth_getBlockByNumber')return a(method,args)
    check(args.length===2&&args[1]===false,'PLAN')
    if(args[0]==='latest'){check(++heads===1,'PLAN');return b}
    check(args[0]===b.number,'PLAN')
    switch(++checks){
     case 1:{
      // No grouped contract call before code, canonical tag and finality.
      const [h,f]=await Promise.all([a(method,args),a(method,['finalized',false]),probe()])
      verifyPin(chain,checkpoint,f)
      return same(h,b)
     }
     case 2:return same(await a(method,args),b) // Multicall3 header
     case 3:{
      const [h]=await Promise.all([a(method,args),probe(),probe()])
      return same(h,b)
     }
     default:throw Error('PLAN')
    }
   }
   try{
    check(jobs.length===5,'ARBSYS_PLAN')
    const s=validate(await S.state(p,{direct:read},trader))
    check(heads===1&&ids===1&&checks===3&&jobs.length===2,'PLAN')
    same(s.block,b)
    await pin(a)
    await Promise.all([C.canonical(a,b),probe(),probe()])
    const error=await proof
    if(error)throw error
    check(!jobs.length,'PLAN')
    return s
   }finally{
    for(const j of jobs)j.reject(Error('CANCELLED'))
   }
  }
  async function mainnet(){
   // The two primary canonical reads still bracket the aggregate. Verify
   // its extra same-tag header with the already independently pinned dRPC
   // path. On transport failure use the original primary header and replay
   // the full independent checkpoint through the existing Kinetiq path.
   const b=direct(p,false,signal,true)
   const secondary=async operation=>{
    try{return await operation()}
    catch(e){if(e.message!=='SECONDARY_TRANSPORT')throw e;return null}
   }
   const ready=secondary(async()=>{await pin(b);return true})
   let head,checks=0,usingSecondary=false
   async function read(method,args=[]){
    if(method!=='eth_getBlockByNumber')return a(method,args)
    check(args.length===2&&args[1]===false,'PLAN')
    if(args[0]==='latest'){
     check(!head,'PLAN')
     head=await a(method,args)
     check(hash(head?.hash)&&hash(head.parentHash)&&+head.number>=cp.height,'WRONG_RELEASE')
     return head
    }
    check(args[0]===head.number,'PLAN')
    if(++checks===2&&await ready){
     const extra=await secondary(async()=>same(await b(method,args),head))
     if(extra){usingSecondary=true;return extra}
    }
    return same(await a(method,args),head)
   }
   const primary=S.state(p,{direct:read},trader).then(validate)
   async function corroborate(){
    const [s]=await Promise.all([primary,ready])
    if(usingSecondary&&await secondary(async()=>{await C.canonical(b,s.block);return true}))return
    const alt=direct(p,false,signal,false)
    await pin(alt)
    await C.canonical(alt,s.block)
   }
   const [s]=await Promise.all([primary,pin(a),corroborate(),primary.then(x=>anchor(C.bounded(a,signal),p.chain,x.block))])
   check(checks===3,'PLAN')
   same(s.block,head)
   return s
  }
  const s=await (test?testnet():mainnet())
  check(!signal.aborted,'TIMEOUT')
  fresh(s.block,Date.now())
  return s
 }
}
function compiler(){
 const fs=require('node:fs'),path=require('node:path')
 const get=(name,pin)=>{
  const file=require.resolve(name),src=fs.readFileSync(file,'utf8')
  const hash=require('node:crypto').createHash('sha1').update('blob '+Buffer.byteLength(src)+'\0').update(src).digest('hex')
  if(pin!==hash)throw Error('STATE_PIN')
  return {file,src}
 }
 const {file,src}=get('../private-readers.cjs','625b6ff66fe5f824f5ebd7ecf761818dfc432e98')
 get('../../v5/state23.cjs','7c1ecc1f3c78f7f8637ab3ade6734d902e0b699e')
 get('../../v5/anchor233.cjs','b92c703efa3b6bf9f305eccfababd2426dc50a18')
 get('../../chain.cjs','558cc6e5add0dd0f065f2061c216ad8e0fa91eb2')
 get('../../../multi/reads.js','f31481549f133ff7379c5e8975db5d20c7afd942')
 const hook='contents:selection(file)'
 if(src.split(hook).length!==2)throw Error('STATE_BUILD')
 const transform=(name,text,network)=>{
  if(name!==require.resolve('../../v5/manual234a.cjs'))return text
  if(network==='testnet'){
   const original='const transport=url!==net.rpcURL?send:C.paced(send,signal,Date.now,undefined,null,net.rpcURL)'
   const status="if(!r.ok)throw Object.assign(Error('RPC_UNAVAILABLE'),{status:r.status})"
   if([original,status].some(t=>text.split(t).length!==2))throw Error('STATE_BUILD')
   text=testnetCadence.toString()+'\n'+text.replace(original,
    "check(p.network==='testnet'&&p.chain===99801&&!drpc&&alternate,'RPC_DENIED');const transport=testnetCadence(send,signal,net)")
    .replace(status,"if(!r.ok||r.headers.has('Retry-After')){await r.body?.cancel();throw Object.assign(Error('RPC_UNAVAILABLE'),{status:r.ok?503:r.status,retryAfter:r.headers.get('Retry-After')})}")
  }
  const left='async function snapshot(',right='module.exports={state}'
  const first=text.indexOf(left),last=text.indexOf(right)
  if(first<0||last<=first||[left,right].some(k=>text.split(k).length!==2))throw Error('STATE_BUILD')
  return text.slice(0,first)+'const snapshot=('+schedule.toString()+')({direct,S,C,anchor,check,hash,fresh})\n'+text.slice(last)
 }
 const m={exports:{}}
 // Trusted build input only. The original compiler still validates
 // manual234a and performs all capability and subset checks.
 new Function('module','require','__dirname','transform',src.replace(hook,'contents:transform(file,selection(file),network)'))(
  m,require('node:module').createRequire(file),path.dirname(file),transform)
 return m.exports.compile
}
module.exports={schedule,compiler,testnetCadence}