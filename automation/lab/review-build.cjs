'use strict'
// Public, reproducible CI build of an UNARMED review candidate. No CLI into
// the lab. Read only public, hash-checked source; write only to a fresh tmpdir.
// No generation of expected values or provider tapes. Keep the sealed A7 intact.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {createHash}=require('node:crypto')
const sha=b=>createHash('sha256').update(b).digest('hex')
const assert=ok=>{if(!ok)throw Error('REVIEW_BUILD')}
const pins={
  "seal": "929a27c30d48b655e6e5b865bb1138fb5d3a29f4f9714e3fc649f059d0849d34",
  "meter": "8fb157bf303c7ed56105fad6446ad5b8e7152d4ae0f21f963d88bde37138001e",
  "compat": "9a5aca7623a7050cd11e5d6cd7fa9de41df9eaeebb23d8b0572c91bcf1962028",
  "budget": "327ec8d787246fa843623735ebab5e9f9f2a4d3a3afb28fb834b8131f5e451ea",
  "driver": "41b87464bf947eacbec799a57ada8627cf12434e68055e4864f12e699b9b8099",
  "audit.test": "c7b5ff79480220a7f617191e6ff9d6e3e8ea4f44965bba43d22e342f098a35b2",
  "plan": "981f262d2ab72947d09e200fd9ca72507270fdbedaf2989a415f214d5000882a",
  "exercise": "1ec27917a10a2c1c8d36066a95ace0e15fbbd69569275dee1a17a022eb12638c",
  "c5": "e4ee183465be72217335a3525c07452abe19957b7bd6494c112e7346b0ed0420",
  "reservation": "994b0f65df2e739474db2b3b7f1cebf11288575e420a8fc45b87b6d8e1b3fe63"
}
function read(n){
 const file=path.join(__dirname,n==='c5'||n==='reservation'?'.':'../dynamic2312a/audit',n+'.cjs')
 assert(fs.lstatSync(file).isFile()&&fs.realpathSync.native(file)===file)
 const data=fs.readFileSync(file)
 assert(sha(data)===pins[n])
 return data.toString('utf8')
}
function change(text,before,after){
 assert(text.split(before).length===2)
 return text.replace(before,()=>after)
}
function source(){
 const files=Object.fromEntries(Object.keys(pins).map(k=>[k,read(k)]))
 const legacy=files.c5.split('const testnet=Object.freeze(')[1].split(')\nfunction legacy')[0]
 const profile=JSON.parse(legacy)
 assert(profile.CHAIN_ID==='99801'&&profile.DRY_RUN==='true'&&profile.MAX_DAILY_WRITES==='0'&&Object.keys(profile).length===11)
 // Case 04 has the same fixed Testnet dry-run profile as 10 and 12.
 // Keep the existing plan API. Require every pinned field, not a new alias.
 files.plan=change(files.plan,
  "      if(k==='ENVIRONMENT')check(v===(cfg.chain===99901?'mainnet':'testnet')||\n        ((i===9||i===11)&&v==='elysium-testnet-dry-run'),'ENVIRONMENT')",
  "      if(k==='ENVIRONMENT'){\n"+
  "        if([3,9,11].includes(i))check(cfg.chain===99801&&require('node:util').isDeepStrictEqual(p.plain,"+legacy+"),'ENVIRONMENT')\n"+
  "        else check(v===(cfg.chain===99901?'mainnet':'testnet'),'ENVIRONMENT')\n      }")
 files.meter=change(files.meter,"grant.used&&Date.now()<grant.until,'RELEASE')",
   "grant.used&&!grant.closing&&Date.now()<grant.until,'RELEASE')\n    grant.closing=true")
 files.meter=change(files.meter,"reply.closed===true&&grants.delete","Date.now()<grant.until&&reply.closed===true&&grants.delete")
 files.meter=change(files.meter,"x=>!x.used&&x.until","x=>!x.used&&!x.reading&&x.until")
 files.meter=change(files.meter,"    lease.used=true","    lease.reading=true")
 files.meter=change(files.meter,"    return reply(event)",
   "    const result=await reply(event)\n    check(Date.now()<lease.until,'EXPIRED')\n    lease.used=true\n    return result")
 const review=`
const {transport,pressure}=require('./reservation.cjs')
const {randomUUID}=require('node:crypto')
const fs=require('node:fs'),path=require('node:path')
// No expected response calculated by this harness can become an approval pin.
// The next independent review has to bind real reference inputs and approve a
// separate build after resolving pre-RPC signer and proof-role incompatibilities.
const reviewedPin=null
function approved(pin){return typeof reviewedPin==='string'&&/^[0-9a-f]{64}$/.test(reviewedPin)&&pin===reviewedPin}
function review(cases,layout){
  check(cases.length===14&&layout.length===14,'COUNT')
  const offline=require('./c5.cjs')
  offline.checkLayout(layout)
  const expected=offline.negativePlan({...require('./seal.cjs'),...require('./plan.cjs')},layout)
  const equal=require('node:util').isDeepStrictEqual
  for(const [i,c] of cases.entries()){
    check(equal(c.plain,expected[i].plain)&&equal(c.argument,expected[i].arg),'SAFETY')
    const numbers=new Map()
    for(const row of c.tape){
      const n=numbers.get(row.requestHash)||0
      check(row.ordinal===n,'ORDINAL')
      numbers.set(row.requestHash,n+1)
    }
    if(i<6)continue
    const suffix=profile(i).chain===99801?'_TEST':''
    const ok=name=>c.tape.some(r=>r.source===name+suffix&&r.status===200)
    check(c.tape.every(r=>r.rank===0)&&ok('HYPER_INFO')&&ok('HYPER_EVM')&&
       (ok('KINETIQ')||!suffix&&(ok('PUBLICNODE')||ok('DRPC'))),'PROOF')
  }
}
// Transport success is only a prerequisite. Bind it to the exact method,
// role, rank and reply. The independently approved input and output digests
// remain mandatory even if these structural checks pass.
function stamp(e,q,b){
  e.status=q.status
  e.validCalls=[]
  if(q.status!==200)return
  if(e.source.startsWith('HYPER_INFO')){
    const v=q.body,s=v?.marginSummary
    const amount=n=>typeof n==='string'&&/^[0-9]+([.][0-9]+)?$/.test(n)
    if(b.type==='clearinghouseState'&&/^0x[0-9a-f]{40}$/i.test(b.user)&&!/^0x0+$/.test(b.user)&&
       !v?.error&&Array.isArray(v?.assetPositions)&&Number.isSafeInteger(v.time)&&v.time>0&&Number.isSafeInteger(e.at)&&v.time<=e.at&&e.at-v.time<15000&&
       amount(s?.accountValue)&&amount(s?.totalMarginUsed))e.validCalls.push(b.type)
    return
  }
  const a=Array.isArray(q.body)?q.body:[q.body]
  if(a.length!==e.types.length)return
  const calls=a.filter((_,k)=>e.types[k]==='eth_call')
  if(calls.length&&calls.every(v=>v?.jsonrpc==='2.0'&&!v.error&&typeof v.result==='string'&&
     /^0x([a-f0-9]{64})+$/i.test(v.result)))e.validCalls.push('eth_call')
}
function checkedEvidence(i,events){
  check(events.length&&events.every(e=>e.rank===0),'PROOF')
  // A successful call cannot mask a failed request to some other selector
  // or account on the same origin. Only the final attempt for that exact
  // request may discharge its obligation in the independently pinned tape.
  const required=new Map()
  for(const e of events){
    for(const kind of ['clearinghouseState','eth_call']){
      if(!e.types.includes(kind))continue
      check(/^[a-f0-9]{64}$/.test(e.requestHash)&&Number.isSafeInteger(e.ordinal),'PROOF')
      const key=e.source+'/'+kind+'/'+e.requestHash
      const prior=required.get(key)
      check(e.ordinal===(prior?prior.ordinal+1:0),'PROOF')
      required.set(key,{ordinal:e.ordinal,ok:e.status===200&&e.validCalls?.includes(kind)})
    }
  }
  check([...required.values()].every(x=>x.ok),'PROOF')
  evidencePaths(i,events.filter(e=>e.status===200&&e.validCalls?.length).map(e=>({...e,types:e.validCalls})))
}
async function isolatedPressure(dir,sdk,controller){
  const home=fs.mkdtempSync(path.join(dir,'pressure-'))
  const mf=new sdk.Miniflare(opts(sdk,home,controller))
  try{
    const w=await mf.getWorker('read-budget')
    const r=await pressure({uuid:randomUUID,call:(x,s)=>call(w,x,s)})
    check(r.ordinaryBoundary===598&&r.critical&&r.retainedDebit&&r.lateGrantReleased,'PRESSURE')
  }finally{await mf.dispose()}
}
`
 let c=change(files.exercise,"async function exercise(root,dir,pin,diagnostic){",review+
   "async function exercise(root,dir,pin,diagnostic){\n  check(!diagnostic&&approved(pin),'SPEC_PIN')")
 c=change(c,'  const {sdk,latest}=platform(root)','  review(cases,t)\n  const {sdk,latest}=platform(root)')
 c=change(c,"  const ids=new Set(),meters=",
   "  await isolatedPressure(dir,sdk,controller)\n  const ids=new Set(),meters=")
 c=change(c,"  let budget,breach=false",`  let budget,breach=false
  const done=new Set(),rows=workers.map(()=>({notes:{}}))
  const gate=transport({call:(x,s)=>call(budget,x,s)})
  const pending={n:0}`)
 c=change(c,"  const guarded=f=>async req=>{try{return await f(req)}catch{return denied()}}",
   "  const guarded=f=>async req=>{pending.n++;try{return await f(req,Date.now())}catch{return denied()}finally{pending.n--}}")
 c=change(c,'    const bindings=Object.fromEntries(b.services.map(([k,j,e])=>[k,bind(j,e)]))',
    '    const bindings=Object.fromEntries(b.services.map(([k])=>[k,denied]))')
 c=change(c,'bindings.RPC_CAPACITY=guarded(async req=>{','bindings.RPC_CAPACITY=guarded(async (req,arrival)=>{')
 c=change(c,'      const reply=await monitor.gate(x,()=>call(budget,x,req.signal))',`      check(!req.headers.has('authorization')&&!req.headers.has('cookie'),'BINDING')
      const reply=await gate.dispatch(monitor,x,{signal:req.signal,arrival,ended:()=>done.has(i)})`)
 c=change(c,'  const mf=new sdk.Miniflare(opts(sdk,dir,controller,[...configs,...bridges]))',
   "  const edges=require('./c5.cjs').inspections(t,workers,latest,configs,rows,sdk,denied)\n"+
   "  const mf=new sdk.Miniflare(opts(sdk,dir,controller,[...configs,...bridges,...edges]))")
 c=change(c,'finally(()=>{inFlight--})','finally(()=>{done.add(i);inFlight--})')
 c=change(c,'    await wait(100)',`    await wait(100)
    check(pending.n===0&&done.size===14,'INCOMPLETE')
    const counts=gate.finish()
    check(Object.keys(counts).every(k=>['QUEUED','HANDOFF','DENIED'].includes(k)),'INCOMPLETE')
    check(rows[4].notes.REPORTER_INSPECT===1&&rows[4].notes.VERIFIER_INSPECT===1,'PROOF')`)
 c=change(c,'    stats=meters.map(mon=>mon.finish())',`    stats=meters.map(mon=>mon.finish())
    check(counts.HANDOFF===stats.reduce((s,m)=>s+m.closed,0),'INCOMPLETE')`)
 c=change(c,"      return monitor.physical(req.url,body,e=>{",
   "      check(!done.has(i)&&!req.signal?.aborted,'AFTER_RETURN')\n      return monitor.physical(req.url,body,e=>{")
 c=change(c,"        const q=consume(spec.tape,e,body)",
   "        const q=consume(spec.tape,e,body)\n        stamp(e,q,body)")
 c=change(c,"    for(let i=6;i<14;i++)evidencePaths(i,stats[i].events)",
   "    for(const s of stats)check(s.events.some(e=>e.status===200&&e.types.some(t=>!['eth_chainId','eth_blockNumber','eth_getCode'].includes(t))),'NO_BUSINESS')\n    for(let i=6;i<14;i++)checkedEvidence(i,stats[i].events)")
 c=change(c,"  check(!breach,'ISOLATION')","  check(!breach&&pending.n===0,'ISOLATION')")
 c=change(c,'module.exports={exercise,bridge,gate14,evidencePaths}','module.exports={exercise,bridge,gate14,evidencePaths,review,approved,stamp,checkedEvidence}')
 files.exercise=c
 // Block before restart with no reviewed vector. No intake of operator-supplied pins.
 files.driver=change(files.driver,'  restart(root)\n  return exercise(root,dir,pin,mode===\'diagnose-july\')',
   "  check(mode==='run'&&require('./exercise.cjs').approved(pin),'SPEC_PIN')\n  restart(root)\n  return exercise(root,dir,pin,mode==='diagnose-july')")
 return files
}
function build(){
 const files=source()
 const dir=fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()),'review-'))
 try{
   for(const [name,data] of Object.entries(files)){
    const file=path.join(dir,name+'.cjs')
    fs.writeFileSync(file,data,{mode:0o600,flag:'wx'})
    assert(sha(fs.readFileSync(file))===sha(data))
   }
   return dir
 }catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e}
}
module.exports={source,build}
