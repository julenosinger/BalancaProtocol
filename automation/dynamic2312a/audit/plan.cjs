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
function readInput(a,i){
  const {method}=profile(i)
  data(a)
  if(method==='fetch'){
    exact(a,['path','method','body'])
    check(/^\/[a-z0-9/-]*(?:status|read|quote|fee|fees|price|offer|market|balance|snapshot|health|rpc)(?:\?[A-Za-z0-9_=&.-]+)?$/i.test(a.path)&&
      !/\/\/|sign|submit|settle|transfer|publish|send|prepare|approve|execute|hedge|activate/i.test(a.path),'ROUTE')
    check(a.method==='GET'&&a.body===null||a.method==='POST'&&a.body&&typeof a.body==='object','FETCH')
  }else check(Array.isArray(a)&&a.length<=8,'ARGS')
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
      if(k==='ENVIRONMENT')check(v.toLowerCase()===(cfg.chain===99901?'mainnet':'testnet'),'ENVIRONMENT')
    }
    check(Number.isSafeInteger(p.deadlineMs)&&p.deadlineMs>0&&p.deadlineMs<53000,'DEADLINE')
    readInput(p.argument,i)
    exact(p.expect,['fields','digest'])
    const f=p.expect.fields
    check(Array.isArray(f)&&new Set(f).size===f.length&&f.length>=2&&
      f.every(s=>typeof s==='string'&&/^[a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)*$/.test(s))&&
      f.some(s=>/price|mid|bid|ask|book|blockNumber|fee|amount|balance|position|markPx|exposure|depth|inventory|margin|reserve|proof/i.test(s))&&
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
function verify(value,expected){
  check(value&&typeof value==='object'&&!value.error&&value.ok!==false&&value.success!==false,'REJECTED')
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
module.exports={topology,validate,verify,consume,readInput,TOPOLOGY}
