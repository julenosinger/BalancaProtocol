'use strict'
// Two distinct input commitments. A digest in exec-spec (or supplied by the
// subject) is not a trusted reference. This module has no CLI or approval
// setter, no network, no tape producer and no write path to the private VM.
const {createHash}=require('node:crypto')
const {isDeepStrictEqual:same}=require('node:util')
const hash=b=>createHash('sha256').update(b).digest('hex')
const check=(ok,c)=>{if(!ok)throw Error(c)}
function fields(i){
 check(Number.isInteger(i)&&i>=0&&i<14,'COUNT')
 if(i===1)return ['blockNumber','feeSell','feeBuy','gasSell','gasBuy']
 if(i===2||i===5)return ['block','blockHash','revision','sequence','operatorAddress']
 if(i===0||i===3)return ['tape.context.mark','tape.context.oracle','tape.book.bids.0.price',
  'tape.book.asks.0.price','tape.external.mark','tape.external.oracle','tape.external.hash']
 if(i===4)return ['market.prices.mark','market.prices.oracle','market.prices.externalMark',
  'market.prices.externalOracle','market.prices.hash']
 return ['block.number','block.hash','prices.mark','prices.oracle','prices.externalMark','prices.externalOracle',
  'prices.hash','info.position','info.margin','l1Read.position','l1Read.margin']
}
function match(cases,review,manifest){
 const digest=v=>hash(JSON.stringify(v))
 const integer=n=>Number.isSafeInteger(n)&&n>=0
 const pin=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)&&!/^0+$/.test(s)
 const bytes32=s=>typeof s==='string'&&/^0x[a-f0-9]{64}$/i.test(s)&&BigInt(s)>0n
 const positive=n=>typeof n==='string'&&/^[1-9][0-9]{0,77}$/.test(n)
 const scaled=v=>{
  check(typeof v==='string'&&/^\d{1,24}(?:[.]\d{1,18})?$/.test(v),'DECIMAL')
  const [n,f='']=v.split('.')
  return BigInt(n+f.padEnd(18,'0')).toString()
 }
 const samples=new Set(),events=new Set(),tapes=new Set()
 check(Array.isArray(cases)&&cases.length===14&&review?.manifest===manifest&&
   review.mode==='independent-read-only'&&review.cases?.length===14,'COUNT')
 for(const [i,c] of cases.entries()){
  const ref=review.cases[i],{expect,tape,...input}=c
  check(ref.id===i+1&&ref.input===digest(input)&&ref.chain===c.chain&&
    pin(ref.capture)&&!events.has(ref.capture)&&!samples.has(ref.capture),'CASE')
  samples.add(ref.capture)
  check(integer(ref.started)&&ref.started>0&&integer(ref.completed)&&ref.completed>=ref.started&&
    ref.completed-ref.started<c.deadlineMs,'CLOCK')
  const keys=fields(i)
  check(same(keys,expect.fields)&&Array.isArray(ref.output)&&ref.output.length===keys.length&&
    ref.output.every((x,j)=>Array.isArray(x)&&x.length===2&&x[0]===keys[j]&&
       (typeof x[1]==='string'&&x[1].length>0&&x[1].length<4096||integer(x[1])))&&
    digest(ref.output)===expect.digest,'PROJECTION')
  check(Array.isArray(tape)&&tape.length>0&&tape.length===ref.responses?.length&&
    !tapes.has(digest(tape)),'TAPE')
  tapes.add(digest(tape))
  const last=new Map()
  for(const [j,r] of tape.entries()){
   const event=ref.responses[j],prior=last.get(r.requestHash)
   check(pin(event.capture)&&!samples.has(event.capture)&&!events.has(event.capture)&&event.digest===digest(r)&&
    r.ordinal===(prior?prior.ordinal+1:0)&&r.source.endsWith('_TEST')===(c.chain===99801),'RESPONSE')
   events.add(event.capture)
   check(integer(event.sent)&&integer(event.received)&&event.sent>=ref.started&&event.received>=event.sent&&
     event.received<=ref.completed&&(!prior||event.sent>=prior.received),'CLOCK')
   last.set(r.requestHash,{...r,received:event.received})
  }
  const valid=[...last.values()]
  check(valid.every(x=>x.status===200&&x.retryAfter===null),'INCOMPLETE')
  const from=source=>valid.some(q=>q.source===source)
  const target=Object.fromEntries(ref.output)
  // Check block witnesses against the actual RPC bodies and the original
  // normalized method/params commitment, not an extra flag in the review.
  const wire=new Map()
  for(const [j,r] of tape.entries()){
   if(r.source.startsWith('HYPER_INFO')||r.status!==200)continue
   const calls=ref.responses[j].requests,replies=[].concat(r.body)
   check(Array.isArray(calls)&&calls.length>0&&calls.length<=12&&calls.length===replies.length&&
     digest([r.source,calls])===r.requestHash,'REQUEST')
   if(!wire.has(r.source))wire.set(r.source,[])
   for(const [k,row] of replies.entries()){
    const [m,p]=calls[k]
    check(typeof m==='string'&&Array.isArray(p)&&row.jsonrpc==='2.0'&&!row.error&&row.result!=null,'RPC')
    wire.get(r.source).push({method:m,params:p,result:row.result})
   }
  }
  function anchor(source,chain,tag,hash,minimum=1){
   const rows=wire.get(source)??[],chainRows=rows.filter(x=>x.method==='eth_chainId')
   check(chainRows.length>0&&chainRows.every(x=>Number(BigInt(x.result))===chain),'CHAIN')
   const headers=rows.filter(x=>x.method==='eth_getBlockByNumber'&&x.params[1]===false)
   let blocks
   if(tag)blocks=headers.filter(x=>x.params[0]===tag)
   else{
    // Never count the symbolic head as a numbered confirmation. The separate
    // ABI projection verifies the previous-block proof in the aggregate path.
    const aggregate=rows.some(x=>x.method==='eth_call'&&x.params[1]==='latest'&&
     x.params[0]?.to?.toLowerCase()==='0xca11bde05977b3631167028862be2a173976ca11'&&
     x.params[0].data?.startsWith('0x252dba42'))
    const anchored=headers.find(x=>x.result.hash===hash&&x.params[0]===x.result.number)
    check(anchored,'ANCHOR')
    const h=anchored.result
    const quantity=s=>typeof s==='string'&&/^0x(?:0|[1-9a-f][0-9a-f]*)$/.test(s)
    check(quantity(h.number)&&h.number!=='0x0'&&quantity(h.timestamp)&&bytes32(h.parentHash)&&
      (h.baseFeePerGas===undefined||quantity(h.baseFeePerGas)),'BLOCK')
    const heads=headers.filter(x=>x.params[0]==='latest')
    blocks=headers.filter(x=>x.params[0]===h.number)
    const related=headers.filter(x=>x.result.hash===hash||x.result.number===h.number||
      x.params[0]===h.number||(!aggregate&&x.params[0]==='latest'))
    check((aggregate||heads.length>0)&&related.every(x=>x.params.length===2&&
     (x.params[0]===h.number||(!aggregate&&x.params[0]==='latest'))&&x.result.hash===hash&&
     x.result.number===h.number&&x.result.timestamp===h.timestamp&&x.result.parentHash===h.parentHash&&
     x.result.baseFeePerGas===h.baseFeePerGas),'HYPER_FORK')
   }
   check(blocks.length>=minimum,'ANCHOR')
   const h=blocks[0].result,ts=Number(BigInt(h.timestamp))*1000
   check(integer(ts)&&ref.completed>=ts&&ref.completed-ts<15000&&bytes32(h.hash)&&
     (!hash||h.hash===hash)&&blocks.every(x=>x.result.hash===h.hash&&x.params[0]===h.number&&
     x.result.number===h.number&&x.result.timestamp===h.timestamp&&x.result.baseFeePerGas===h.baseFeePerGas),'BLOCK')
   return [h.number,h.hash,h.timestamp,h.baseFeePerGas]
  }
  if(i===4){
   // The existing sealed C5 instrument and its post-history pressure
   // challenge both reserve 520. A 120-unit public fills trace belongs
   // to a different controller profile. Never relabel it for private replay.
   const heavy=tape.flatMap((r,j)=>r.rank===3&&r.source==='HYPER_INFO'&&r.status===200?[j]:[])
   check(heavy.length===1,'HISTORY')
   const j=heavy[0],ev=ref.responses[j],q=ev.history,r=tape[j]
   check(ev.units===520&&['userFillsByTime','userNonFundingLedgerUpdates'].includes(q?.type)&&
     digest([r.source,q])===r.requestHash&&Array.isArray(r.body)&&
     (q.type!=='userFillsByTime'||r.body.length<2000),'HISTORY_PROFILE')
  }
  if(i===1){
   check(from('PUBLICNODE')&&from('DRPC')&&integer(target.blockNumber)&&target.blockNumber>32750801&&
     keys.slice(1).every(k=>positive(target[k])),'FEE')
   const pair=['PUBLICNODE','DRPC']
   const heads=pair.map(k=>{
    const q=wire.get(k).filter(x=>x.method==='eth_blockNumber')
    check(q.length===1&&integer(Number(BigInt(q[0].result))),'HEAD')
    return Number(BigInt(q[0].result))
   })
   check(target.blockNumber===Math.min(...heads),'HEAD')
   const [u,v]=pair.map(k=>anchor(k,c.chain,'0x'+target.blockNumber.toString(16),null,3))
   check(same(u,v),'FORK')
   continue
  }
  if(i===2||i===5){
   check((i===2?from('PUBLICNODE')&&(from('DRPC')||from('KINETIQ')):from('KINETIQ_TEST'))&&
    /^0x[1-9a-f][a-f0-9]*$/.test(target.block)&&bytes32(target.blockHash)&&
    positive(target.revision)&&positive(target.sequence)&&/^0x[0-9a-f]{40}$/i.test(target.operatorAddress),'STATE')
   const h=anchor(i===2?'PUBLICNODE':'KINETIQ_TEST',c.chain,target.block,target.blockHash)
   if(i===2)check(same(h,anchor(from('DRPC')?'DRPC':'KINETIQ',c.chain,target.block,target.blockHash)),'FORK')
   continue
  }
  const main=c.chain===99901,idx=main?159:135,suffix=main?'':'_TEST'
  const info='HYPER_INFO'+suffix
  const response=body=>{
    const q=last.get(digest([info,body]))
    check(q?.source===info&&ref.completed-q.received<15000,'INFO')
    return q.body
  }
  check(from('HYPER_EVM'+suffix),'ANCHOR')
  const [meta,ctx]=response({type:'metaAndAssetCtxs'})
  check(meta.universe.length===ctx.length&&meta.universe.filter(x=>x.name==='HYPE').length===1&&
    meta.universe[idx].name==='HYPE'&&!meta.universe[idx].isDelisted&&meta.universe[idx].szDecimals===2,'ASSET')
  const mark=scaled(ctx[idx].markPx),oracle=scaled(ctx[idx].oraclePx)
  const first=i===0||i===3
  const prefix=first?'tape.context.':i===4?'market.prices.':'prices.'
  const b=first?'tape.external.':prefix
  const a=target[b+(first?'mark':'externalMark')],o=target[b+(first?'oracle':'externalOracle')]
  const near=(x,y)=>BigInt(x)*100n>=BigInt(y)*99n&&BigInt(x)*100n<=BigInt(y)*101n
  check([mark,oracle,a,o].every(positive)&&target[prefix+'mark']===mark&&target[prefix+'oracle']===oracle&&
    bytes32(target[b+'hash'])&&near(mark,a)&&near(oracle,o)&&near(mark,oracle)&&near(a,o),'PRICES')
  anchor('HYPER_EVM'+suffix,main?999:998,null,target[b+'hash'])
  if(first){
   const book=response({type:'l2Book',coin:'HYPE'})
   check(Array.isArray(book?.levels)&&book.levels.length===2,'BOOK')
   for(const [j,side] of book.levels.entries()){
    check(Array.isArray(side)&&side.length>0&&side.length<=20,j?'EMPTY_ASK':'EMPTY_BID')
    let prev
    for(const level of side){
     const p=scaled(level.px)
     check(positive(p)&&positive(scaled(level.sz))&&(!prev||(j?BigInt(p)>prev:BigInt(p)<prev)),'BOOK')
     prev=BigInt(p)
    }
   }
   const [bid,ask]=book.levels.map(side=>scaled(side[0].px))
   check(book.coin==='HYPE'&&integer(book.time)&&book.time<=ref.completed&&ref.completed-book.time<15000&&
    positive(bid)&&BigInt(ask)>BigInt(bid)&&bid===target['tape.book.bids.0.price']&&ask===target['tape.book.asks.0.price'],'BOOK')
  }
  if(i>=6){
   const origins=(main?['PUBLICNODE','DRPC','KINETIQ']:['KINETIQ_TEST']).filter(from)
   check(origins.length>0,'ORIGINS')
   for(const source of origins)anchor(source,c.chain,target['block.number'],target['block.hash'])
  }
  if(i>=6)check(tape.every(q=>q.rank===0)&&bytes32(target['block.hash'])&&/^0x[1-9a-f][a-f0-9]*$/.test(target['block.number'])&&
   /^-?(?:0|[1-9][0-9]*)$/.test(target['info.position'])&&/^(?:0|[1-9][0-9]*)$/.test(target['info.margin'])&&
   target['info.position']===target['l1Read.position']&&target['info.margin']===target['l1Read.margin']&&
   (main?(from('KINETIQ')||from('PUBLICNODE')||from('DRPC')):from('KINETIQ_TEST')),'ROLE')
 }
 return {formatMatches:14,certified:0,deploymentAllowed:false}
}
// Historical observations are valid only in the recorded capture window.
// Use this lookup after match() and before consume() removes tape entries.
// The independent archive commits the clocks, digest, origin and ordinal.
// Do not alter the pressure meter's e.at or expose a clock to a Worker.
function captureTimes(cases,review){
 const key=q=>JSON.stringify([q.source,q.requestHash,q.ordinal])
 const entries=cases.map(({tape},i)=>{
  const r=review.cases[i],byKey=new Map()
  for(const [j,row] of tape.entries()){
   const event=r.responses[j],k=key(row)
   check(!byKey.has(k)&&event.digest===hash(JSON.stringify(row))&&
    Number.isSafeInteger(event.sent)&&Number.isSafeInteger(event.received)&&
    event.sent>=r.started&&event.sent<=event.received&&event.received<=r.completed,'CLOCK')
   byKey.set(k,{received:event.received,completed:r.completed})
  }
  return byKey
 })
 return (i,e)=>{
  const row=entries[i]?.get(key(e))
  check(row&&entries[i].delete(key(e)),'CAPTURE')
  return row
 }
}
// Extend the pinned candidate only in memory. Both pins remain empty pending
// separately reviewed inputs. Original plan.validate, physical meter and all
// teardown, pressure and isolation checks are still mandatory.
function source(){
 const fs=require('node:fs')
 check(hash(fs.readFileSync(require.resolve('../lab/trace-review.cjs')))==='d746ba2f28e4288eab7758497ab3e087895d05eca4a6c629f222941cca567019','BUILD_DRIFT')
 const files=require('../lab/trace-review.cjs').source()
 const hook='  review(cases,t)\n'
 check(files.exercise.split(hook).length===2&&files.exercise.includes('const reviewedPin=null'),'BUILD_DRIFT')
 const injected=[
 '  const referencePin=null',
 '  check(typeof referencePin==="string"&&/^[a-f0-9]{64}$/.test(referencePin)&&referencePin!==pin,"REFERENCE_PIN")',
 '  const independent=json(read(root,"reference-2312a.json",referencePin))',
 '  check(independent.spec===pin,"REFERENCE_SPEC")',
 '  require("./vector.cjs").match(cases,independent,require("./seal.cjs").PIN)',
 '  const captured=require("./vector.cjs").captureTimes(cases,independent)'
 ].join('\n')+'\n'
 const vector=["'use strict'","const {sha:hash,check}=require('./seal.cjs')",
   "const {isDeepStrictEqual:same}=require('node:util')",fields.toString(),match.toString(),captureTimes.toString(),"module.exports={match,captureTimes}"].join('\n')
 let exercise=files.exercise.replace(hook,()=>hook+injected)
 const amend=(a,b)=>{check(exercise.split(a).length===2,'BUILD_DRIFT');exercise=exercise.replace(a,()=>b)}
 amend('        stamp(e,q,body)','        stamp(e,q,body,captured(i,e))')
 amend('function stamp(e,q,b){','function stamp(e,q,b,record){')
 amend('v.time<=e.at&&e.at-v.time<15000',
  'Number.isSafeInteger(record?.received)&&Number.isSafeInteger(record.completed)&&'+
  'v.time<=record.received&&record.received<=record.completed&&record.completed-v.time<15000')
 return {...files,exercise,vector}
}
module.exports={fields,match,source,captureTimes}
