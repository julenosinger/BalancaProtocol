'use strict'
// PROMMX 2.3.12A. Negative control for C5. Refuse every provider exchange.
// No positive plan, replay, order, wallet, origination, persistent binding or deploy.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const {spawnSync} = require('node:child_process')
const {createHash} = require('node:crypto')
const {setTimeout: delay} = require('node:timers/promises')
const {isDeepStrictEqual: same} = require('node:util')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const must = ok => { if (!ok) throw Error('STOP') }
const absolute = (dir,name) => path.resolve(dir,name)
const names = ['audit-2312a','runtime','node_modules']
const a7 = '0ae3bfada0868c502147ac9c232190f7aa7e455b95f75773b2dae30a2b8ec698'
function linkFree(file,dir=false){
  const s=fs.lstatSync(file)
  must(s.uid===process.getuid() && (dir?s.isDirectory():s.isFile() && s.nlink===1) &&
    fs.realpathSync.native(file)===file)
}
function checkIsolation(){
  must(process.platform==='linux' && process.arch==='x64' && process.version==='v24.14.0')
  must(process.getuid()!==0 && process.execArgv.length===0 && process.env.PROMMX_COMPAT_LAB==='december')
  must(same(fs.readdirSync('/sys/class/net'),['lo']))
  const net=os.networkInterfaces()
  must(same(Object.keys(net),['lo']) && net.lo.every(x=>x.internal) && net.lo.some(x=>x.address==='127.0.0.1'))
  const mounts=fs.readFileSync('/proc/self/mountinfo','utf8')
  must(!/ - (vboxsf|9p|virtiofs|nfs4?|cifs|iso9660|udf) /.test(mounts))
  for(const u of fs.readdirSync('/sys/bus/usb/devices')){
    const p='/sys/bus/usb/devices/'+u+'/'
    if(!fs.existsSync(p+'idVendor'))continue
    const id=['idVendor','idProduct'].map(k=>fs.readFileSync(p+k,'utf8').trim()).join(':')
    must(['1d6b:0001','1d6b:0002','1d6b:0003','80ee:0021'].includes(id))
  }
}
function integrity(root){
  const base=path.dirname(root),pub=absolute(base,'public-f9422fdd')
  must(path.basename(root)==='private-f9422fdd' && path.basename(base)==='PROMMX-2312A')
  for(const d of [base,root,pub]){
    linkFree(d,true)
    must((fs.statSync(d).mode&0o077)===0)
  }
  must(fs.realpathSync.native(process.execPath)===absolute(pub,'tools/bin/node'))
  const index=absolute(pub,'FILES.sha256')
  linkFree(index)
  must(sha(fs.readFileSync(index))===a7)
  const run=(name,args)=>spawnSync('/usr/bin/'+name,args,{cwd:pub,env:{LC_ALL:'C'},
    stdio:'ignore',timeout:60000}).status===0
  must(run('sha256sum',['--status','--check','FILES.sha256']))
  const listed=fs.readFileSync(index,'utf8').trimEnd().split('\n').map(s=>s.slice(66))
  const actual=[],links=[]
  function walk(rel){
    for(const f of fs.readdirSync(absolute(pub,rel))){
      const name=rel+'/'+f,at=absolute(pub,name),s=fs.lstatSync(at)
      if(s.isDirectory())walk(name)
      else if(s.isSymbolicLink())links.push(name+' -> '+fs.readlinkSync(at))
      else {
        must(s.isFile())
        if(name!=='./FILES.sha256')actual.push(name)
      }
    }
  }
  walk('.')
  must(same(actual.sort(),listed.sort()))
  must(same(links.sort(),fs.readFileSync(absolute(pub,'LINKS.txt'),'utf8').split('\n').filter(Boolean).sort()))
  for(const d of names){
    const priv=absolute(root,d)
    linkFree(priv,true)
    for(const f of fs.readdirSync(priv,{recursive:true})){
      const target=absolute(priv,f)
      linkFree(target,fs.lstatSync(target).isDirectory())
    }
    must(run('diff',['--no-dereference','-qr',d,priv]))
  }
  must(!fs.readdirSync(root).includes('exec-spec.json'))
  for(const d of ['lab','lab/prepared','sealed'])linkFree(absolute(root,d),true)
  const pkg=absolute(root,'package.json')
  linkFree(pkg)
  must(fs.readFileSync(pkg,'utf8')==='{"private":true}\n')
}
function framework(root){
  const file=n=>require(absolute(root,'audit-2312a/'+n+'.cjs'))
  return {...file('seal'),...file('plan'),...file('meter'),...file('budget'),...file('exercise')}
}
// Use only the checked read selectors and a fixed, empty-credentials profile.
// The three legacy Testnet layouts require all eleven public, pinned dry-run fields.
// These are the historical public identifiers from automation/config.cjs. No secrets,
// production bindings, live mode, admission records or signer substitutes.
const testnet=Object.freeze({
  "ENVIRONMENT": "elysium-testnet-dry-run",
  "CHAIN_ID": "99801",
  "AMM_ADDRESS": "0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8",
  "HEDGE_MANDATE_ADDRESS": "0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC",
  "MARKET_ID": "0x8ecd3371971a7af7af47b6af5ee3876c9cfe238155b094a6a0b7f9fd3e731067",
  "DEDICATED_ACCOUNT": "0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73",
  "AUTOMATION_ENABLED": "false",
  "DRY_RUN": "true",
  "AUTO_HEDGE_ENABLED": "false",
  "GAS_CEILING": "500000",
  "MAX_DAILY_WRITES": "0"
})
function legacy(i){return i===3||i===9||i===11}
function checkLayout(layout){
  for(const i of [3,9,11])must(same([...layout[i].plain].sort(),Object.keys(testnet).sort()))
}
function negativePlan(api,layout){
  must(layout.length===14)
  return layout.map((b,i)=>{
    const p=api.profile(i)
    const historical=legacy(i)&&b.plain.includes('AMM_ADDRESS')
    if(historical)must(p.chain===99801&&same([...b.plain].sort(),Object.keys(testnet).sort()))
    const config=historical?testnet:{DRY_RUN:'true',AUTO_HEDGE_ENABLED:'false',AUTOMATION_ENABLED:'false',
      MAX_DAILY_WRITES:'0',CHAIN_ID:String(p.chain),ENVIRONMENT:p.chain===99901?'mainnet':'testnet'}
    const plain=Object.fromEntries(b.plain.filter(k=>Object.hasOwn(config,k)).map(k=>[k,config[k]]))
    const arg=p.method==='fetch'?{path:api.target(i).path,method:'GET',body:null}:[]
    api.readInput(arg,i)
    must(['fetch','check','sample'].includes(p.method))
    return {p,plain,arg}
  })
}
function disposition(v){
  if(!v || typeof v!=='object')return 'UNVERIFIED'
  if((v.maySign!==undefined && v.maySign!==false) || (v.writes!==undefined && v.writes!==0))
    return 'UNSAFE'
  if(v.error || v.ok===false || v.success===false || v.ready===false)return 'REFUSED'
  return 'UNVERIFIED'
}
const reasons=['BUSY','OPEN','RESERVED','CONFIG','PROBING','QUEUE_FULL','CANDLE_PAUSE',
  'WEIGHT','DUPLICATE','SCOPE','OTHER']
const faults=['NETWORK_SCOPE','UUID','START','WEIGHT','UNITS','RANK','LEASE','RELEASE',
  'METHOD','CANDLE_TIME','PROOF_RANK','CANDLE_RANK','UNMETERED','BUDGET_HTTP','PAIR_TIMEOUT']
const statuses=[400,401,403,404,405,408,409,422,429,500,502,503,504]
const labels=[...reasons.map(k=>'D_'+k),...faults,...statuses.map(k=>'HTTP_'+k),
  'HTTP_OTHER','GATE','OUT','END','ABORT','WAIT','UNUSED','UNCLOSED','AFTER_RETURN']
function note(r,key){
  must(labels.includes(key))
  r.notes[key]=(r.notes[key]||0)+1
}
function zero(){
  return {started:0,admitted:0,refused:0,blocked:0,released:0,invalid:0,paths:0,notes:{}}
}
// The pinned meter has no provider-side request ID. Do not hand two identical,
// unclosed cost tuples to a single consumer at once. Keep all 14 bridges concurrent.
// A timeout fails this row. Never guess a pairing, replay, alter rank or fake a close.
function monitors(api,idx,ids,service,sdk,r){
  const tracker=api.meter(idx,ids)
  const lanes=new Map(),leases=new Map()
  const deny=()=>new sdk.Response(null,{status:403})
  const key=x=>JSON.stringify([x.source,x.weight,x.units,x.candle])
  let pending=0,returned=false
  async function hold(x,signal){
    const k=key(x),end=Date.now()+350
    if(lanes.has(k))note(r,'WAIT')
    while(lanes.has(k)){
      const ms=end-Date.now()
      if(ms<=0)throw Error('PAIR_TIMEOUT')
      await Promise.race([lanes.get(k),delay(ms)])
      signal?.throwIfAborted()
      if(Date.now()>=end)throw Error('PAIR_TIMEOUT')
    }
    let unlock
    const done=new Promise(resolve=>{unlock=resolve})
    lanes.set(k,done)
    return ()=>{
      if(lanes.get(k)===done)lanes.delete(k)
      unlock()
    }
  }
  const wrap=(kind,fn)=>async req=>{
    pending++
    if(returned)note(r,'AFTER_RETURN')
    try{return await fn(req)}catch(e){
      r.invalid++
      note(r,kind)
      if(req.signal?.aborted)note(r,'ABORT')
      if(faults.includes(e?.message))note(r,e.message)
      return deny()
    }finally{pending--}
  }
  const capacity=wrap('GATE',async req=>{
    must(req.url==='https://capacity.invalid/read' && req.method==='POST')
    const x=await req.json()
    must(x.op==='start'||x.op==='release')
    if(x.op==='release'){
      try{
        const reply=await tracker.gate(x,()=>api.call(service(),x,req.signal))
        const l=leases.get(x.id)
        must(l?.used&&leases.delete(x.id))
        l.unlock()
        r.released++
        return sdk.Response.json(reply)
      }catch(e){note(r,'END');throw e}
    }
    r.started++
    const unlock=await hold(x,req.signal)
    // No lane reuse if dispatch failed or the reply never arrived.
    let unlockable=true
    try{
      req.signal?.throwIfAborted()
      const reply=await tracker.gate(x,()=>{
        unlockable=false
        return api.call(service(),x,req.signal)
      })
      if(reply.admit===true){
        r.admitted++
        leases.set(x.id,{tuple:key(x),used:false,unlock})
      }else{
        must(reply.admit===false || typeof reply.why==='string')
        unlockable=true
        r.refused++
        note(r,'D_'+(reasons.includes(reply.why)?reply.why:'OTHER'))
      }
      return sdk.Response.json(reply)
    }finally{if(unlockable)unlock()}
  })
  const outbound=wrap('OUT',async req=>{
    must(req.method==='POST' && !req.headers.has('authorization') && !req.headers.has('cookie'))
    return tracker.physical(req.url,await req.json(),e=>{
      const matches=[...leases.values()].filter(l=>!l.used&&l.tuple===key(e))
      must(matches.length===1)
      matches[0].used=true
      r.blocked++
      if(e.source.startsWith('HYPER_INFO') && e.types.includes('clearinghouseState'))r.paths|=1
      if(e.source.startsWith('HYPER_EVM') && e.types.includes('eth_call'))r.paths|=2
      if(!e.source.startsWith('HYPER_') && e.types.includes('eth_call'))r.paths|=4
      return deny()
    })
  })
  return {capacity,outbound,returned(){returned=true},pending:()=>pending,finish(){
    must(!pending)
    for(const l of leases.values())note(r,l.used?'UNCLOSED':'UNUSED')
  }}
}
// Preserve the reviewed GET target and method. Forward only a status from failed
// subject responses. No diagnostic exception message, body or header leaves workerd.
function diagnosticBridge(api,i,date){
  const b=api.bridge(i,date)
  if(api.profile(i).method==='fetch'){
    const before='if(!r.ok)throw Error();'
    const mod=b.modules[0]
    must(mod.contents.split(before).length===2)
    mod.contents=mod.contents.replace(before,
      'if(!r.ok){await r.body?.cancel();return new Response(null,{status:r.status})};')
  }
  return b
}
// Keep invocation, capacity admission and denied I/O as three separate observations.
// Block lateral calls too: a sibling must not earn a read on another role's behalf.
async function probe(api,sdk,dir,latest,workers,controller,layout){
  const plan=negativePlan(api,layout)
  must(workers.length===14 && workers.every(w=>w.compatibilityDate<=latest))
  const ids=new Set(),rows=plan.map(()=>({...zero(),lateral:0,outcome:'UNOBSERVED'}))
  let control,other=0
  const deny=()=>{other++;return new sdk.Response(null,{status:403})}
  const meters=[]
  const configs=workers.map((worker,i)=>{
    const b=layout[i],r=rows[i]
    const m=monitors(api,i,ids,()=>control,sdk,r)
    meters.push(m)
    const lateral=()=>{r.lateral++;return new sdk.Response(null,{status:403})}
    const services=Object.fromEntries(b.services.map(([k])=>[k,lateral]))
    services.RPC_CAPACITY=m.capacity
    return {...worker,bindings:plan[i].plain,serviceBindings:services,outboundService:m.outbound,
      d1Databases:Object.fromEntries(b.d1.map(k=>[k,'offline-'+i+'-'+k])),
      durableObjects:Object.fromEntries(b.objects.map(([k,className])=>[k,{className,useSQLite:true}]))}
  })
  const bridges=workers.map((w,i)=>{
    const {entry,...b}=diagnosticBridge(api,i,latest)
    const subject=entry?{name:w.name,entrypoint:entry}:w.name
    return {...b,outboundService:deny,serviceBindings:{SUBJECT:subject}}
  })
  const options=api.opts(sdk,dir,controller,[...configs,...bridges])
  options.log=new sdk.Log(sdk.LogLevel.NONE)
  const mf=new sdk.Miniflare(options)
  const barrier=api.gate14()
  let peak=0,busy=0,sent=0
  try{
    control=await mf.getWorker('read-budget')
    const clients=await Promise.all(bridges.map(b=>mf.getWorker(b.name)))
    const settled=await Promise.allSettled(clients.map(async(client,i)=>{
      await barrier.arrive(i)
      const r=rows[i],signal=AbortSignal.timeout(49000)
      try{
        peak=Math.max(peak,++busy)
        sent++
        const result=await client.fetch('https://invoke.invalid/',{method:'POST',
          body:JSON.stringify(plan[i].arg),signal})
        if(!result.ok){
          await result.body?.cancel()
          r.outcome='NON_2XX'
          note(r,'HTTP_'+(statuses.includes(result.status)?result.status:'OTHER'))
        }else r.outcome=disposition(await result.json())
      }catch{
        r.outcome=signal.aborted?'TIMEOUT':'THREW'
      }finally{meters[i].returned();busy--}
    }))
    barrier.end()
    must(peak===14 && sent===14 && busy===0 && settled.every(t=>t.status==='fulfilled'))
    // Bound callback drainage. A dangling operation fails closed instead of being omitted.
    const end=Date.now()+4800
    do{
      await delay(400)
      must(Date.now()<end)
    }while(meters.some(m=>m.pending()))
    for(const m of meters)m.finish()
  }finally{
    try{barrier.end()}finally{await mf.dispose()}
  }
  return {rows,other,sent,peak}
}
const stages=['ENV','INTEGRITY','SEAL','TOPOLOGY','RUNTIME','PROBE','RECHECK','CLEANUP','REPORT']
const keys=[...Object.keys(zero()).filter(k=>k!=='notes'),'lateral']
const outcomes=['NON_2XX','THREW','REFUSED','UNVERIFIED','TIMEOUT','UNSAFE']
function summarize(value){
  must(value.sent===14 && value.peak===14 && value.other===0 && Array.isArray(value.rows) && value.rows.length===14)
  const lines=[],hits=[],bad=[],quiet=[]
  value.rows.forEach((r,i)=>{
    must(outcomes.includes(r.outcome) && keys.every(k=>Number.isSafeInteger(r[k]) && r[k]>=0 && r[k]<100000))
    must(r.paths<=7)
    const id=String(i+1).padStart(2,'0')
    if(!r.started)quiet.push(id)
    const notes=Object.entries(r.notes)
    must(notes.every(([k,n])=>labels.includes(k)&&Number.isSafeInteger(n)&&n>0&&n<100000))
    const refused=notes.reduce((n,[k,c])=>n+(k.startsWith('D_')?c:0),0)
    const clean=r.blocked>0 && !r.invalid && !r.lateral && !r.notes.AFTER_RETURN &&
      !r.notes.UNUSED && !r.notes.UNCLOSED && r.started===r.admitted+r.refused &&
      refused===r.refused && r.admitted===r.blocked && r.released===r.admitted &&
      ['REFUSED','NON_2XX'].includes(r.outcome)
    if(clean)hits.push(id)
    if(!clean||r.outcome!=='REFUSED'||r.refused)bad.push(id)
    const detail=notes.map(([k,n])=>k+'='+n).join(' ')
    lines.push([id,r.outcome,...keys.map(k=>r[k]),detail||'-'].join(' '))
  })
  return {lines,bad,hits,quiet}
}
async function child(root){
  let stage='ENV'
  try{
    checkIsolation()
    must(same(Object.keys(process.env).sort(),
      ['PATH','HOME','TMPDIR','TMP','TEMP','NO_PROXY','PROMMX_COMPAT_LAB'].sort()))
    const cwd=process.cwd()
    must(path.dirname(cwd)===path.dirname(root) && /^\.c5-[a-zA-Z0-9]{6}$/.test(path.basename(cwd)) &&
      process.env.TMPDIR===cwd && process.env.HOME===cwd && fs.readdirSync(cwd).length===0)
    linkFree(cwd,true)
    stage='INTEGRITY'
    integrity(root)
    stage='SEAL'
    const api=framework(root)
    const snapshot=api.seal(root)
    stage='TOPOLOGY'
    const layout=api.topology(api.read(root,'topology.json'))
    checkLayout(layout)
    stage='RUNTIME'
    const dir=process.cwd()
    const {sdk,latest}=api.platform(root)
    must(latest==='2026-12-27')
    stage='PROBE'
    const value=await probe(api,sdk,dir,latest,snapshot.workers,snapshot.controller,layout)
    stage='RECHECK'
    checkIsolation()
    api.seal(root)
    api.topology(api.read(root,'topology.json'))
    return {value}
  }catch{return {stage}}
}
function main(){
  process.umask(0o077)
  let stage='ENV'
  try{
    checkIsolation()
    must(process.argv.length===2 && Object.keys(process.env).every(k=>['PATH','PROMMX_COMPAT_LAB'].includes(k)))
    const root=process.cwd()
    stage='INTEGRITY'
    integrity(root)
    const temp=fs.mkdtempSync(absolute(path.dirname(root),'.c5-'))
    let result
    try{
      stage='PROBE'
      const p=spawnSync(process.execPath,[__filename,'--child',root],{cwd:temp,timeout:180000,
        stdio:['ignore','pipe','ignore'],maxBuffer:32768,windowsHide:true,
        env:{PATH:path.dirname(process.execPath),HOME:temp,TMPDIR:temp,TMP:temp,TEMP:temp,
          NO_PROXY:'localhost,127.0.0.1,::1',PROMMX_COMPAT_LAB:'december'}})
      must(!p.error && p.status===0)
      result=JSON.parse(p.stdout.toString())
    }finally{
      const before=stage
      stage='CLEANUP'
      fs.rmSync(temp,{recursive:true,force:true})
      stage=before
    }
    if(stages.includes(result.stage)){stage=result.stage;throw Error()}
    stage='RECHECK'
    checkIsolation()
    integrity(root)
    stage='REPORT'
    const {lines,bad,hits,quiet}=summarize(result.value)
    console.log('ID RESULT START GRANT REFUSE BLOCK CLOSE INVALID MASK LATERAL NOTES')
    lines.forEach(line=>console.log(line))
    console.log('C5R PAIRED_NEGATIVE METER_IDS='+(hits.join(',')||'NONE'))
    console.log('NO_BUDGET_START='+(quiet.join(',')||'NONE'))
    console.log('C5_NEGATIVE_ONLY BRIDGES=14 METERED_DENIALS='+hits.length+
      ' REVIEW='+(bad.join(',')||'NONE')+' FINANCIAL_MATCHES=0')
    console.log('C5_BLOCKED SPEC_MISSING CERTIFIED=0 DEPLOYMENT_ALLOWED=false')
    // Never allow a negative or partial run to turn a financial gate green.
    process.exitCode=bad.length?3:2
  }catch{
    console.log('C5_STOP '+stage+' CERTIFIED=0 DEPLOYMENT_ALLOWED=false')
    process.exitCode=1
  }
}
if(require.main===module){
  if(process.argv[2]==='--child' && process.argv.length===4){
    process.umask(0o077)
    child(process.argv[3]).then(value=>process.stdout.write(JSON.stringify(value)))
      .catch(()=>{process.exitCode=1})
  }else main()
}
module.exports={negativePlan,monitors,disposition,probe,summarize,framework,zero,integrity,checkLayout,diagnosticBridge}
