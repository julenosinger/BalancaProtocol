'use strict'
// Local read-only operator input. Never treat an execution plan or a report as proof.
const {check,exact,json,sha,profile}=require('./seal.cjs')
const {scope}=require('./meter.cjs')
const TOPOLOGY='13c8922ce878b5e1b8f6655801650be8defb5c4b3543b4a14273e8d4d94843a7'
function topology(bytes){
  check(sha(bytes)===TOPOLOGY,'TOPOLOGY')
  const t=json(bytes)
  check(t.length===14,'TOPOLOGY')
  return t
}
function data(v){
  if(Array.isArray(v)){v.forEach(data);return}
  if(v&&typeof v==='object'){
    for(const [k,d] of Object.entries(v)){
      check(!/^(?:__proto__|prototype|constructor)$|secret|token$|bearer|private.?key|authorization|signature|password|cookie|credential/i.test(k),'PRIVATE_KEY')
      data(d)
    }
  }else if(typeof v==='string'){
    check(!/-----BEGIN|bearer\s|https?:\/\/|eth_send|eth_sign|personal_sign|sendRaw|prepareMarket|[\\\x00-\x1f]/i.test(v),'PRIVATE_DATA')
  }
}
// No generic fetch paths. In particular /quote may begin an aggregate and request seals.
function target(i){
  const paths={0:'/api/v5/live?network=mainnet',1:'/intent/fees',3:'/live?network=testnet'}
  check(Object.hasOwn(paths,i),'ROUTE')
  return {origin:i===1?'https://private.invalid':'https://offline.invalid',path:paths[i]}
}
function readInput(a,i){
  data(a)
  if(profile(i).method==='fetch'){
    exact(a,['path','method','body'])
    check(a.method==='GET'&&a.body===null&&a.path===target(i).path,'ROUTE')
  }else check(Array.isArray(a)&&a.length===0,'ARGS')
}
function validate(plan,m,t){
  exact(plan,['manifest','mode','cases'])
  check(plan.manifest===require('./seal.cjs').PIN&&plan.mode==='read-only'&&
    Array.isArray(plan.cases)&&plan.cases.length===14,'COUNT')
  const fixed={DRY_RUN:'true',AUTO_HEDGE_ENABLED:'false',AUTOMATION_ENABLED:'false',MAX_DAILY_WRITES:'0'}
  const distinct=new Set()
  plan.cases.forEach((p,i)=>{
    exact(p,['service','chain','role','entry','method','plain','argument','expect','tape','deadlineMs'])
    const cfg=profile(i)
    check(p.service===m.consumers[i].service&&!distinct.has(p.service)&&
      Object.entries(cfg).every(([k,v])=>v===p[k]),'IDENTITY')
    distinct.add(p.service)
    exact(p.plain,t[i].plain)
    data(p.plain)
    for(const [k,v] of Object.entries(p.plain)){
      check(typeof v==='string'&&v.length<=4096,'CONFIG')
      if(Object.hasOwn(fixed,k))check(v===fixed[k],'SAFETY')
      if(k==='CHAIN_ID')check(v===String(cfg.chain),'CHAIN')
      if(k==='ENVIRONMENT')check(v===(cfg.chain===99901?'mainnet':'testnet')||
        ((i===9||i===11)&&v==='elysium-testnet-dry-run'),'ENVIRONMENT')
    }
    check(Number.isSafeInteger(p.deadlineMs)&&p.deadlineMs>0&&p.deadlineMs<53000&&
      p.deadlineMs>({witness:0,reconciler:1450,reporter:2900,verifier:4350}[cfg.role]??0),'DEADLINE')
    readInput(p.argument,i)
    exact(p.expect,['fields','digest'])
    const f=p.expect.fields
    check(Array.isArray(f)&&new Set(f).size===f.length&&f.length>=2&&
      f.every(s=>typeof s==='string'&&/^[a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)*$/.test(s))&&
      f.some(s=>(cfg.method==='check'&&s==='block')||/price|mid|bid|ask|book|blockNumber|fee|amount|balance|position|markPx|exposure|depth|inventory|margin|reserve|proof/i.test(s))&&
      /^[0-9a-f]{64}$/.test(p.expect.digest),'ORACLE')
    check(Array.isArray(p.tape)&&p.tape.length>0&&p.tape.length<=128,'TAPE')
    const seen=new Set()
    for(const q of p.tape){
      exact(q,['source','requestHash','ordinal','rank','status','retryAfter','body'])
      scope(i,q.source)
      const key=q.requestHash+':'+q.ordinal
      check(!seen.has(key)&&/^[a-f0-9]{64}$/.test(q.requestHash)&&Number.isSafeInteger(q.ordinal)&&
        q.ordinal>=0&&q.ordinal<128&&[0,1,2,3].includes(q.rank)&&[200,409,429,503].includes(q.status)&&
        (q.retryAfter===null||Number.isSafeInteger(q.retryAfter)&&q.retryAfter>0&&q.retryAfter<=60),'EVENT')
      seen.add(key)
      data(q.body)
    }
  })
  return plan.cases
}
function verify(value,expected,i){
  check(value&&typeof value==='object'&&!value.error&&value.ok!==false&&value.success!==false,'REJECTED')
  if(i!==undefined){
    const cfg=profile(i)
    check(!Object.hasOwn(value,'maySign')||value.maySign===false,'SAFETY')
    check(!Object.hasOwn(value,'writes')||value.writes===0,'SAFETY')
    check(!Object.hasOwn(value,'chain')||value.chain===cfg.chain,'CHAIN')
    if(cfg.method==='check')check(value.contract==='VERIFIED_V5'&&value.paused===false&&
      value.ready!==false&&value.healthy!==false,'PROOF')
    if(i>=6)check(value.chain===cfg.chain&&value.role===cfg.role&&value.maySign===false&&
      value.writes===0&&value.authorizedOnChain===true&&
      // This is evidence of reads only. No signing identity may be injected into the lab.
      value.identity==='NOT_CONFIGURED'&&value.contract==='VERIFIED_V5'&&
      value.ready!==false&&value.paused!==true&&
      Array.isArray(value.issues)&&value.issues.length===0&&
      value.prices?.agree===true&&value.prices.validSpread===true&&
      value.prices.hyperChain===(cfg.chain===99901?999:998),'PROOF')
  }
  const projected=expected.fields.map(k=>{
    let v=value
    for(const name of k.split('.')){
      check(v!==null&&typeof v==='object'&&Object.hasOwn(v,name),'FIELD')
      v=v[name]
    }
    check(typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.trim()!==''&&v.length<4096,'VALUE')
    return [k,v]
  })
  check(sha(JSON.stringify(projected))===expected.digest,'MISMATCH')
}
function consume(tape,event,body){
  const index=tape.findIndex(q=>q.requestHash===event.requestHash&&q.ordinal===event.ordinal)
  check(index>=0,'UNEXPECTED_READ')
  const [q]=tape.splice(index,1)
  check(q.source===event.source&&q.rank===event.rank,'ATTRIBUTION')
  if(q.status===200&&!event.source.startsWith('HYPER_INFO')){
    const batch=Array.isArray(body)
    const ids=(batch?body:[body]).map(x=>x.id)
    const rows=batch?q.body:[q.body]
    check(Array.isArray(rows)&&rows.length===ids.length,'BATCH')
    const replies=rows.map((r,n)=>{
      check(r&&r.jsonrpc==='2.0'&&Object.hasOwn(r,'result')&&!r.error,'RPC')
      if(event.types[n]==='eth_chainId'){
        const chain=event.source.startsWith('HYPER_EVM')?999:99901
        check(Number(BigInt(r.result))===(event.source.endsWith('_TEST')?chain-(chain===999?1:100):chain),'REPLAY_CHAIN')
      }
      return {...r,id:ids[n]}
    })
    return {...q,body:batch?replies:replies[0]}
  }
  return q
}
module.exports={target,topology,validate,verify,consume,readInput,TOPOLOGY}
