'use strict'
const t=require('node:test'),a=require('node:assert/strict')
const {connect}=require('../../vault/live-view.cjs'),{model,indicative}=require('../../vault/live-model.cjs')
const D=require('../../vault/depth237a.cjs'),T=require('../../vault/ticket237a.cjs')
const P=require('../../vault/payment236.cjs'),O=require('../../vault/operations.cjs'),R=require('../../vault/review235.cjs')
const {record}=require('../v5/releases234.cjs')
const now=1720000000000,trader='0x3333333333333333333333333333333333333333'
const c={key:'mainnet',chain:99901},base=10n**18n
const response=(at=now,chain=99901)=>{
 const network=chain===99901?'mainnet':'testnet'
 return {network,chain,maySign:false,writes:0,planHash:record(chain).planHash,
  tape:{index:chain===99901?159:135,chain,key:network,coin:'HYPE',started:at,errors:{},
   context:{index:chain===99901?159:135,szDecimals:2,received:at,oracle:String(70n*base),mark:String(70n*base)},
   book:{time:at,bids:[{price:String(70n*base),size:String(base*197159n/100n)}],
    asks:[{price:String(71n*base),size:String(base)}]}}}
}
const v={...model(response(),c,now),market:{fee:10n},atomic:true}
const amount=base/1000n
t('237a · fractional AMM sale smaller than the hedge lot uses bid depth and Q6 fee',()=>{
 const n=P.input('0,001',false,v,now).size
 a.equal(n,amount)
 a.equal(v.book.bidSize,197159n*base/100n)
 a.deepEqual(indicative(v,n,false,now),{gross:70000n,fee:70n,value:69930n,price:70n*base,slippage:0n,impact:0n,gas:null,executable:false})
})
t('237a · buys are exact WHYPE base sizes bounded by a six-decimal USDC budget',()=>{
 const buy=P.input('0.073574',true,v,now)
 a(buy.size>=amount&&buy.size<amount*101n/100n)
 a.equal(indicative(v,amount,true,now).value,71071n)
 a.throws(()=>P.input('0.0735741',true,v,now))
 a.throws(()=>P.input('0.1',true,v,now+15000))
})
t('237a · stale L2, stale mark, no offers, real shortfall and dust are distinct',()=>{
 const changed=book=>({...v,book:{...v.book,...book}})
 a.match(D.issue(v,amount,false,now+15000),/Price snapshot expired/)
 a.match(D.issue(changed({time:now-15000}),amount,false,now),/book expired/)
 a.equal(indicative(changed({time:now-15000}),amount,false,now),null)
 a.match(D.issue(changed({askSize:0n}),amount,true,now),/No HYPE asks/)
 a.match(D.issue(v,base*2n,true,now),/below this size/)
 a.match(D.issue(v,1n,false,now),/precision/)
 a(D.stale(v,now+15000))
 a(!D.stale(v,now+14999))
})
t('237a · late book never regresses a fresh book, extends a cutoff or crosses releases',()=>{
 const prev=response(),old=response(now-1000),other=response(now-1000,99801)
 a.equal(D.retain(prev,old,now).tape.book.time,now)
 a.equal(D.retain(prev,old,now+15000),old)
 a.equal(D.retain(prev,other,now),other)
 a.equal(D.retain(prev,{...old,planHash:'wrong'},now).tape.book.time,now-1000)
 old.tape.errors.book='RPC_UNAVAILABLE'
 a.equal(D.retain(prev,old,now),old)
})
t('237a · paced deadline-aware refresh, backoff and unmodified V4 cadence',()=>{
 a.equal(D.cadence(response(),now+6600,0),3400)
 a.equal(D.cadence(response(),now+16000,0),2500)
 a.equal(D.cadence(response(),now,2),32000)
 a.equal(D.cadence({},now,0),8000)
})
t('237a · on-demand reads join polling and a network change cancels stale delivery',async()=>{
 const jobs=[],seen=[]
 const stream=connect({clock:()=>now,delay:()=>0,cancel:()=>{},changed:x=>seen.push(x.chain),
  read:(sel,signal,urgent)=>new Promise(resolve=>jobs.push({signal,urgent,resolve}))})
 const old=stream.select(c)
 await Promise.resolve()
 a.equal(stream.refresh(true),old)
 a.equal(jobs.length,1)
 const next=stream.select({chain:99801,key:'testnet'})
 await Promise.resolve()
 a(jobs[0].signal.aborted)
 jobs[0].resolve(response());jobs[1].resolve(response(now,99801))
 await Promise.all([old,next])
 a.deepEqual(seen,[99801])
 const urgent=stream.refresh(true)
 await Promise.resolve()
 a.equal(jobs[2].urgent,true)
 jobs[2].resolve(response(now,99801));await urgent
 a.deepEqual(seen,[99801,99801]);stream.stop()
})
t('237a · delayed or failed RPC recovers on next read, never re-dates a snapshot',async()=>{
 let count=0,at=now
 const seen=[],stream=connect({clock:()=>at,delay:()=>0,cancel:()=>{},changed:x=>seen.push(x?.book?.time),
  read:async()=>{if(++count===2)throw Error('429');return response(at)}})
 await stream.select(c);at+=17000;await stream.refresh(true);await stream.refresh(true)
 a.deepEqual(seen,[now,undefined,at]);stream.stop()
})
const pay={buy:false,budget:amount,size:amount}
const market=(chain=99901)=>{
 const p=record(chain)
 return {c:{chain},plan:p,a:{address:p.history[0].to},revision:8n,sequence:1n,b:{height:5},
  arb:{height:'5',id:String(chain)},base:{available:amount*10n,token:'0x1234567890123456789012345678901234567890',symbol:'WHYPE',dp:18},
  quote:{available:700000n,token:'0x1111111111111111111111111111111111111111',symbol:'USDC',dp:6},
  maxSize:amount*5n,minInventory:0n,maxInventory:base,target:base,maxSkew:base,
  economicExposure:amount*10n,minMargin:10000000n,pending:0n,active:0n}
}
const s=market(),w={from:trader,balance:amount,allowance:0n}
for(const [name,balance,allowance,next] of [
 ['balance too low',amount-1n,amount,null],['zero allowance',amount,0n,'approveSwap'],
 ['partial allowance',amount,amount-1n,'approveSwap'],['sufficient allowance',amount,amount,'sendSwap']]){
 t('237a · '+name+' selects only its eligible review',()=>{
  a.equal(T.route({required:amount,w:{balance,allowance}}),next)
 })
}
t('237a · exact allowance is separate from the signed swap and any reset',()=>{
 const p=T.approval(s,trader,pay,amount,w)
 const decode=x=>O.erc.decodeFunctionData('approve',x.tx.data)
 a.equal(p.kind,'approve');a.equal(p.proof,undefined);a.equal(p.tx.to,s.base.token)
 a.equal(decode(p)[0],s.a.address);a.equal(decode(p)[1],amount)
 a.equal(decode(T.approval(s,trader,pay,amount,{...w,allowance:7n}))[1],0n)
 a.throws(()=>T.approval(s,trader,pay,amount+1n,{...w,balance:base}))
 a.throws(()=>T.approval(s,trader,pay,amount,{...w,from:s.a.address}))
 a.throws(()=>T.approval(s,trader,pay,amount,{...w,allowance:amount}))
})
t('237a · actual token balance and allowance rechecked on approval confirmation',async()=>{
 const p=T.approval(s,trader,pay,amount,w)
 const call=async(_,args)=>O.erc.encodeFunctionResult(args[0].data.startsWith('0x70a08231')?'balanceOf':'allowance',
  [args[0].data.startsWith('0x70a08231')?amount:0n])
 a.deepEqual((await T.renewApproval({...s,call},trader,pay,p.approvalIntent)).tx,p.tx)
 for(const m of [{...s,revision:9n},{...s,sequence:2n},market(99801)])
  await a.rejects(T.renewApproval(m,trader,pay,p.approvalIntent),/changed/)
})
t('237a · change of account, direction, size, revision or sequence invalidates proof reuse',()=>{
 const k=T.scope(s,trader,pay),p={key:k,until:now+10000,proof:{expires:now+10000,order:{deadline:now/1000+18},pair:{info:{observedAt:now/1000},read:{observedAt:now/1000}}}}
 a(T.reusable(p,k,now));a(!T.reusable(p,k,now+5500))
 for(const key of [T.scope(s,s.a.address,pay),T.scope(s,trader,{...pay,buy:true}),
  T.scope(s,trader,{...pay,size:1n}),T.scope({...s,revision:9n},trader,pay),T.scope({...s,sequence:2n},trader,pay),T.scope(market(99801),trader,pay)])
  a(!T.reusable(p,key,now))
})
t('237a · margin gate applies to increased risk, never a blanket Operator gate',()=>{
 const at=Date.now(),x={chain:99901,market:{address:s.a.address},matched:true,started:at,accountTime:at,external:{time:at},position:0n,free:0n}
 a.throws(()=>T.checkMarket(s,pay,x),/margin/)
 T.checkMarket(s,{...pay,buy:true},x)
 T.checkMarket({...s,operator:0n},pay,{...x,free:11800000n})
 T.checkMarket(s,pay,{...x,accountTime:at-16000}) // stale display data cannot grant a proof
 a.throws(()=>T.checkMarket({...s,paused:true},pay,x),/paused/)
})
t('237a · four-proof read and release check overlap, drift or cancellation discards result',async()=>{
 let signed=0,read=0,saved=0
 const options={s,who:trader,payment:pay,valid:()=>true,progress:()=>{},view:()=>null,
  fetchProof:async()=>{signed++;await Promise.resolve();a.equal(signed,read);return {order:{maxIn:amount,minOut:1n}}},
  read:async()=>{read++;return s},trade:async(f,who,buy,size,proof)=>({atomic:{size,input:size,output:1n,buy},proof,w,required:size,until:Date.now()+8000}),
  save:()=>saved++}
 a.equal((await T.collect(options)).next,'approveSwap')
 a.equal(saved,1)
 await a.rejects(T.collect({...options,valid:()=>false}),/changed/)
 await a.rejects(T.collect({...options,read:async()=>{read++;return {...s,sequence:2n}}}),/sequence/)
 a.equal(saved,1)
})
t('237a · visual timers never extend expired economic evidence',()=>{
 a.equal(R.duration('approve'),180000);a.equal(R.duration('swap'),60000)
 a.equal(R.current({block:{time:now},until:now+7000},now+6500),false)
})
t('237a · a BUSY response renews the RPC snapshot and discards the first in-flight read',async()=>{
 const signals=[],attempts=[],first=s.b.height
 let saved
 const fetchProof=async(_s,_who,_buy,_size,signal,onAttempt)=>R.requestProof(false,'{}',signal,async()=>{
  const n=attempts.push(signals.length)
  return n===1?Response.json({error:'BUSY'},{status:429}):Response.json({order:{maxIn:String(amount),minOut:'2'}})
 },async()=>{},onAttempt)
 const r=await T.collect({s,who:trader,payment:pay,valid:()=>true,progress:()=>{},view:()=>null,signal:new AbortController().signal,
  fetchProof,read:async signal=>({...s,b:{height:first+signals.push(signal)},arb:{...s.arb,height:String(first+signals.length)}}),
  trade:async(row,who,buy,size,proof)=>({atomic:{size,input:size,output:2n,buy},proof,w,required:size,until:Date.now()+5000}),
  save:x=>{saved=x}})
 a.deepEqual(attempts,[1,2])
 a(signals[0].aborted);a(!signals[1].aborted)
 a.equal(saved.state.b.height,first+2);a.equal(r.s,saved.state)
})
t('237a · fast coordinator starts one matching snapshot, even before the scheduling delay',async()=>{
 let count=0
 const r=await T.collect({s:{...s,readMs:9480},who:trader,payment:pay,valid:()=>true,progress:()=>{},view:()=>null,
  fetchProof:async()=>({order:{maxIn:amount,minOut:1n}}),
  read:async()=>{count++;await new Promise(resolve=>setTimeout(resolve,40));return s},
  trade:async(row,who,buy,size,proof)=>({atomic:{size,input:size,output:1n,buy},proof,w,required:size,until:Date.now()+5000}),
  save:()=>{}})
 a.equal(r.next,'approveSwap');a.equal(count,1)
})
t('237a · only the same valid swap with inclusion headroom may enter the final preflight',()=>{
 const p={kind:'swap',block:{time:now},until:now+12000,proof:{expires:now+12000,
  order:{deadline:now/1000+16},pair:{info:{observedAt:now/1000},read:{observedAt:now/1000}}}}
 a(T.ready(p,now));a(!T.ready(p,now+8001));a(!T.ready(p,now+12001))
 a(!T.ready({...p,kind:'approve'},now))
 a(!T.ready({...p,block:{time:now-15000}},now))
 a(!T.ready({...p,proof:{...p.proof,expires:now+999}},now))
})
t('237a · an exact approval rechecks latest allowance and balance before handoff',async()=>{
 const p=T.approval(s,trader,pay,amount,w)
 const check=(balance,allowance)=>T.checkAllowance({...s,raw:async(method,[tx,tag])=>{
  a.equal(method,'eth_call');a.equal(tx.to,s.base.token);a.equal(tag,'latest')
  const b=tx.data.startsWith('0x70a08231')
  return O.erc.encodeFunctionResult(b?'balanceOf':'allowance',[b?balance:allowance])
 }},p)
 await check(amount,0n)
 await a.rejects(check(amount-1n,0n),/changed/)
 await a.rejects(check(amount,1n),/changed/)
 await a.rejects(check(amount,amount),/sufficient/)
 await a.rejects(T.checkAllowance(s,{...p,tx:{...p.tx,to:trader}}),/Wrong approval token/)
})
for(const mode of ['revoked','changed account','expired','rejection','lost response']){
 t('237a · wallet boundary · '+mode,async()=>{
  const {dispatch}=require('../../vault/operation-log.cjs')
  const p={...T.approval(s,trader,pay,amount,w),chain:99901,nonce:'0x1',simulation:'0x'}
  let handoffs=0,reserved=0,rejected=0,committed=0,valid=true
  const provider={request:async({method})=>method==='eth_accounts'?[mode==='changed account'?s.a.address:trader]:method==='eth_chainId'?'0x1863d':'0x1'}
  const log={reserve:()=>{reserved++;return {}},reject:()=>rejected++,put:()=>committed++}
  const raw=async(method,[tx])=>method==='eth_getBlockByNumber'?{hash:'expected'}:method==='eth_getTransactionCount'?'0x1':tx===p.tx?'0x':'0x8'
  const fail=dispatch({s:{...s,b:{hash:'expected',time:Date.now()},raw},p,provider,log,valid:()=>valid,
   checkpoint:async()=>{if(mode==='revoked')throw Error('revoked');if(mode==='expired')valid=false},
   handoff:async(_,o)=>{handoffs++;a.equal(o.method,'eth_sendTransaction');a.equal(o.params[0].chainId,'0x1863d')
    if(mode==='rejection')throw Object.assign(Error('cancelled'),{code:4001})
    throw Error('unconfirmed')}})
  await a.rejects(fail,/revoked|changed|cancelled|unconfirmed/)
  a.equal(handoffs,['rejection','lost response'].includes(mode)?1:0)
  a.equal(reserved,handoffs);a.equal(committed,0);a.equal(rejected,mode==='rejection'?1:0)
 })
}
const approvalCase=()=>{
 const call=async(_,params)=>params[0].data.startsWith('0x70a08231')?
  O.erc.encodeFunctionResult('balanceOf',[w.balance]):O.erc.encodeFunctionResult('allowance',[0n])
 const state={...s,call,b:{...s.b,time:now}}
 const next={...state,b:{height:6,time:now},arb:{...s.arb,height:'6'}}
 const initial=T.approval(state,trader,pay,amount,w)
 return {s:state,initial,who:trader,payment:pay,valid:()=>true,view:()=>null,clock:()=>now,
  load:async()=>next,simulate:async(row,p)=>({...p,block:row.b}),progress:()=>{}}
}
t('237a · a 12-second-old approval checkpoint is renewed independently from the price proof',async()=>{
 const opts=approvalCase()
 opts.s.b.time=now-12000
 const {p,fresh}=await T.simulateApproval(opts)
 a.equal(fresh.b.height,6);a.deepEqual(p.tx,opts.initial.tx);a(!p.proof)
})
t('237a · slow RPC that expires during approval simulation retries only that read path once',async()=>{
 const opts=approvalCase()
 let calls=0
 const out=await T.simulateApproval({...opts,simulate:async(row,p)=>{
  if(!calls++)throw Error('Evidence expired · refresh the review.')
  return opts.simulate(row,p)
 }})
 a.equal(calls,2);a.equal(out.fresh.b.height,6);a.equal(out.p.tx.data,opts.initial.tx.data)
 calls=0
 await a.rejects(T.simulateApproval({...opts,simulate:async()=>{calls++;throw Error('Evidence expired')}}),/expired/)
 a.equal(calls,2)
})
t('237a · approval recovery cannot cross a changed block, market revision, sequence or network',async()=>{
 const opts=approvalCase()
 opts.s.b.time=now-13000
 for(const altered of [{b:{...s.b,height:4}},{revision:9n},{sequence:2n},market(99801)])
  await a.rejects(T.simulateApproval({...opts,load:async()=>({...await opts.load(),...altered})}),/changed/)
})
t('237a · no retry on insufficient gas, wallet changes or a failed financial check',async()=>{
 const opts=approvalCase()
 let loads=0
 for(const error of ['Insufficient native gas balance.','Allowance already sufficient.','Wrong identity.'])
  await a.rejects(T.simulateApproval({...opts,load:async()=>{loads++},simulate:async()=>{throw Error(error)}}),e=>e.message===error)
 a.equal(loads,0)
 await a.rejects(T.simulateApproval({...opts,valid:()=>false}),/changed/)
})
function confirmationCase(){
 const f=approvalCase(),calls=[]
 const raw=async(method,params)=>{
  calls.push(method)
  if(method==='eth_call')return f.s.call(method,params)
  a.equal(method,'eth_getBlockByNumber')
  return {number:'0x5',hash:'prior'}
 }
 const state={...f.s,raw,b:{height:6,time:now,tag:'0x6',hash:'fresh'},arb:{height:6,id:99901}}
 const p={...f.initial,chain:99901,amm:s.a.address,fees:{fields:{}},block:{tag:'0x5',height:5,time:now-100000,hash:'prior'}}
 return {...f,p,who:trader,state,load:async()=>state,calls}
}
t('237a · late confirmation preserves the original approval and rechecks current funds on a new canonical snapshot',async()=>{
 const f=confirmationCase()
 const verified=await T.confirmApproval(f)
 a.equal(verified.s.b.height,6)
 a.equal(f.p.block.time,now-100000)
 a.equal(f.p.tx.data,T.approval(s,trader,pay,amount,w).tx.data)
 await verified.checkpoint()
 a.equal(f.calls.filter(x=>x==='eth_call').length,2)
 a.equal(f.calls.filter(x=>x==='eth_getBlockByNumber').length,1)
})
t('237a · a reorg, expired new snapshot or a changed order cannot reach the wallet',async()=>{
 const f=confirmationCase()
 for(const state of [{...f.state,revision:9n},{...f.state,sequence:2n},{...f.state,c:{chain:99801}},
  {...f.state,b:{...f.state.b,time:now-15000}}])
  await a.rejects(T.confirmApproval({...f,load:async()=>state}),/changed|expired/)
 const dropped=await T.confirmApproval({...f,p:{...f.p,block:{...f.p.block,hash:'reorganized'}}})
 await a.rejects(dropped.checkpoint(),/checkpoint/)
 await a.rejects(T.confirmApproval({...f,who:s.a.address}),/scope/)
 await a.rejects(T.confirmApproval({...f,valid:()=>false}),/changed/)
})
t('237a · explicit approval preflight keeps a single latest simulation and fee estimate, then stops at user rejection',async()=>{
 const f=confirmationCase(),hits={}
 const sim=O.erc.encodeFunctionResult('approve',[true])
 const raw=f.state.raw
 f.state.raw=async(method,params=[])=>{
  const [x]=params
  if(method==='eth_getTransactionCount')return '0x2'
  if(method==='eth_getBalance')return '0x100000000'
  if(method==='eth_gasPrice')return '0x1'
  if(method==='eth_getBlockByNumber'&&x!=='0x5')return {hash:'fresh'}
  if(method==='eth_call'&&x.data.startsWith('0x70a08231')||method==='eth_call'&&x.data.startsWith('0xdd62ed3e'))return raw(method,params)
  if(method==='eth_call'&&x.to===s.a.address)return '0x8'
  if(method==='eth_call'||method==='eth_estimateGas'){
   a.equal(x.data,f.initial.tx.data)
   hits[method]=(hits[method]||0)+1
   return method==='eth_call'?sim:'0x10000'
  }
  return raw(method,params)
 }
 f.state.b.time=Date.now()
 f.clock=Date.now
 const checked=await T.confirmApproval(f)
 const p={...f.p,simulation:sim,nonce:'0x2',revision:'8',fees:require('../../vault/fees234.cjs').estimate('0x10000','0x1',{},'0x100000000','0x0')}
 const provider={request:async({method})=>method==='eth_accounts'?[trader]:method==='eth_chainId'?'0x1863d':'0x2'}
 const log={reserve:()=>{hits.journal=1},reject:()=>{hits.rejected=1}}
 const handoff=async(_,o)=>{a.equal(o.params[0].data,p.tx.data);throw Object.assign(Error('cancelled'),{code:4001})}
 await a.rejects(require('../../vault/operation-log.cjs').dispatch({...checked,p,provider,log,handoff,valid:()=>true}),/cancelled/)
 a.deepEqual(hits,{eth_call:1,eth_estimateGas:1,journal:1,rejected:1})
})
