'use strict'
// Synthetic failure, arithmetic and wallet tests. Never connect to an RPC or an extension.
const test=require('node:test'),a=require('node:assert/strict')
const P=require('../../vault/lp2311-model.cjs'),O=require('../../vault/operations.cjs')
const addr=n=>'0x'+String(n).padStart(40,'0')
const digest=n=>'0x'+String(n).padStart(64,'0')
const controller=addr(90),account=addr(15),chain=99901
const release={...P.C,active:true,chain,bootstrapPrice:'70000000',controller,pool:addr(91),mandate:addr(92),proofs:addr(93),
 hashes:{controller:digest(1),pool:digest(2),mandate:digest(3),proofs:digest(4)}}
const U=10n**18n,W=U/1000n,M=(1n<<128n)-1n,Q=70000n
function state(extra={}){
 return {account,controller,tag:'0x20',time:BigInt(Math.floor(Date.now()/1000)),version:19n,hash:digest(9),
  b:9n*W,q:9n*Q,supply:9n*W,bootstrapPrice:70000000n,canExit:true,canJoin:true,capB:U/10n,capQ:M,
  wallet:[W,Q],allowance:[W,Q],user:{shares:2n*W,earned:9000n,unlockedAt:0n},...extra}
}
function ticket(s=state(),v=P.join(s,W,Q)){return P.plan(s,v,s.time+180n)}
function journal(){
 const m=new Map(),storage={getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)}
 return (c=release,who=account)=>P.journal(storage,c,who)
}
test('2311 LP pending release is inert, independent of wallet, location or arbitrary config',async()=>{
 a.equal(P.enabled(P.C,P.C.origin),false)
 a.equal(P.enabled(release,release.origin),true)
 for(const c of [{active:false},{controller:null},{pool:P.V.amm},{mandate:P.V.mandate},{proofs:controller},{chain:99801},{hashes:{}},{bootstrapPrice:'0'}]){
  a.equal(P.enabled({...release,...c},release.origin),false)
 }
 a(!P.enabled(release,'https://prommx-swap.julenosinger.workers.dev'))
 let reads=0
 await a.rejects(P.snapshot([async()=>reads++,async()=>reads++],account),/INACTIVE/)
 a.equal(reads,0)
})
test('2311 LP bootstrap identity, two decimals, micro-USDC ceil and dust protection',()=>{
 const s=state({b:0n,q:0n,supply:0n})
 const x=P.input(s,0,O.amount('0,001',18))
 a.equal(x.amount0,W);a.equal(x.shares,W);a.equal(x.amount1,Q)
 a.deepEqual(x,P.input(s,1,O.amount('0.070000',6)))
 a.equal(P.input(s,0,W+1n).amount1,Q+1n)
 for(const n of [0n,1n,10n**12n-1n,M+1n])a.throws(()=>P.input(s,0,n))
 a.throws(()=>P.join(state({q:0n}),W,Q),/POOL_RATIO/)
 a.throws(()=>P.join(state({capB:W-1n}),W,Q),/CAPACITY/)
})
test('2311 LP bilateral MAX obeys wallet, capacities, floor and ceil for 2048 skewed positions',()=>{
 for(let i=1n;i<=2048n;i++){
  const s=state({b:(i+20n)*W+7n,q:i*8719n+111111n,supply:(i+6n)*W,
   wallet:[(i+7n)*W,i*4001n+12000n],capB:5n*W+i,capQ:200000n})
  const x=P.maximum(s)
  a(x.amount0<=s.wallet[0]&&x.amount0<=s.capB&&x.amount1<=s.wallet[1]&&x.amount1<=s.capQ)
  const y=x.shares+1n
  a(y*s.b>s.wallet[0]*s.supply||y*s.b>s.capB*s.supply||y*s.q>s.wallet[1]*s.supply||y*s.q>s.capQ*s.supply)
  const m=P.join(s,x.amount0,x.amount1)
  a.equal(x.shares,m.shares)
  for(const [n,b] of [[x.amount0,s.b],[x.amount1,s.q]])a(n*s.supply>=x.shares*b&&(n-1n)*s.supply<x.shares*b)
 }
})
test('2311 LP direct join uses exact per-token allowance, exact shares, revision, no wrap',()=>{
 const s=state()
 const p=ticket(s)
 a.equal(p.name,'join');a.equal(p.tx.to,controller);a.equal(p.tx.value,'0x0')
 a.deepEqual(Array.from(P.abi.decodeFunctionData('join',p.tx.data)),[W,Q,W,19n,s.time+180n])
 for(const [allowance,k,n] of [[[0n,0n],0,W],[[3n,0n],0,0n],[[W,0n],1,Q],[[W,1n],1,0n]]){
  const q=ticket({...s,allowance})
  a.equal(q.name,'approve');a.equal(q.tx.to,P.V.tokens[k])
  a.deepEqual(Array.from(P.abi.decodeFunctionData('approve',q.tx.data)),[controller,n])
 }
 a.throws(()=>ticket({...s,canJoin:false}),/JOIN_UNAVAILABLE/)
 a.throws(()=>ticket({...s,wallet:[W-1n,Q]}),/BALANCE/)
 a.throws(()=>ticket({...s,q:s.q+77n},p.v),/CHANGED/)
 a.notEqual(ticket({...s,version:s.version+1n}).tx.data,p.tx.data)
})
test('2311 LP one-hour holding period, partial exits, full fee payout and one-sided redemption',()=>{
 const s=state({canJoin:false})
 for(const pc of [25,50,75,100]){
  const v=P.exit(s,pc),ch=2n*W*BigInt(pc)/100n
  a.equal(v.shares,ch);a.equal(v.amount0,ch);a.equal(v.amount1,2n*Q*BigInt(pc)/100n);a.equal(v.fee,9000n)
  a.deepEqual(Array.from(P.abi.decodeFunctionData('exit',ticket(s,v).tx.data)),[ch,v.amount0,v.amount1,s.version,s.time+180n])
  a.throws(()=>ticket({...s,user:{...s.user,unlockedAt:s.time+3600n}},v),/LOCKED/)
  a.throws(()=>ticket({...s,canExit:false},v),/LOCKED/)
  a.throws(()=>ticket(s,{...v,shares:3n*W}),/POSITION/)
 }
 a.equal(P.exit({...s,b:0n},100).amount0,0n)
 a.equal(P.exit({...s,q:0n},100).amount1,0n)
 const tail={...s,b:0n,q:2n,supply:8n,user:{shares:5n,earned:1n}}
 a.throws(()=>P.exit(tail,75),/MINIMUM/)
 a.throws(()=>P.exit({...tail,q:3n, user:{shares:4n,earned:1n}},75),/DUST/)
 a.equal(P.exit({...tail,b:0n,q:0n},100).fee,1n)
 a.throws(()=>P.exit(s,101));a.throws(()=>P.exit({...s,user:{shares:1n}},25))
})
test('2311 LP both contract previews must equal the client, including fee credit',async()=>{
 const s=state()
 for(const v of [P.join(s,W,Q),P.exit(s,50)]){
  const fn=v.kind==='join'?'previewJoin':'previewExit'
  const rpc=(difference=0n)=>async(m,[tx,tag])=>{
   a.equal(m,'eth_call');a.equal(tx.to,controller);a.equal(tag,s.tag)
   const decoded=P.abi.decodeFunctionData(fn,tx.data)
   a.equal(decoded[0],fn==='previewJoin'?v.amount0:account)
   const result=fn==='previewJoin'?[v.shares,v.amount0,v.amount1+difference]:[v.amount0,v.amount1,v.fee+difference]
   return P.abi.encodeFunctionResult(fn,result)
  }
  await P.preview([rpc(),rpc()],s,v)
  await a.rejects(P.preview([rpc(),rpc(1n)],s,v),/RPC_MISMATCH/)
  await a.rejects(P.preview([rpc(1n),rpc(1n)],s,v),/PREVIEW/)
 }
})
// Deterministic block and call fixtures, with optional RPCs intentionally unsupported.
function responder(s,override={},track=[]) {
 return async(method,args=[])=>{
  track.push({method,args})
  const data={eth_call:'0x',eth_chainId:'0x'+chain.toString(16),eth_estimateGas:'0x493e0',
   eth_gasPrice:'0x1dcd6500',eth_getBalance:'0xde0b6b3a7640000',eth_getTransactionCount:'0x1',
   eth_getBlockByNumber:{number:s.tag,hash:s.hash,baseFeePerGas:'0x1dcd6500'},...override}
  if(!Object.hasOwn(data,method))throw Error('unsupported')
  return data[method]
 }
}
const simulate=(s,p,override={},track=[])=>P.simulate([responder(s,override,track),responder(s,override,track)],s,p)
test('2311 LP simulated double RPC caps gas, checks pending and refuses forked blocks',async()=>{
 const s=state(),p=ticket(s)
 const sim=await simulate(s,p)
 a.equal(sim.nonce,'0x1');a(BigInt(sim.fees.worstWei)>BigInt(sim.fees.expectedWei))
 for(const bad of [{eth_call:'0xff'},{eth_getTransactionCount:'0x3'},{eth_getBalance:'0x0'},{eth_getBlockByNumber:{hash:digest(8)}}]){
  await a.rejects(P.simulate([responder(s),responder(s,bad)],s,p))
 }
})
test('2311 LP refusing an ambiguous handoff across restarts, one dispatch only, owner isolation',async()=>{
 const open=journal(),j=open(),wallet={},s=state(),p=await simulate(s,ticket(s))
 let sends=0
 const handoff=async(w,o)=>{
  sends++
  a.equal(w,wallet);a.equal(o.method,'eth_sendTransaction')
  a.deepEqual(o.params[0],{...require('../../vault/gas2311.cjs').apply(p.tx,p.fees.quote),nonce:'0x1',chainId:'0x'+chain.toString(16)})
  a(j.pending());throw Error('simulated interruption')
 }
 const request={wallet,valid:()=>true,j,review:p,p,handoff}
 await a.rejects(P.submit({...request,valid:()=>false}),/CHANGED/)
 await a.rejects(P.submit(request),/interruption/)
 a.equal(open().pending().hash,null)
 await a.rejects(P.submit({...request,j:open()}),/CHANGED/)
 a(!open(release,addr(16)).pending());a(!open({...release,chain:99801}).pending());a.equal(sends,1)
 const cancel=journal()()
 await a.rejects(P.submit({...request,j:cancel,handoff:async()=>{throw Object.assign(Error('rejected'),{code:4001})}}))
 a(!cancel.pending())
 const hash=await P.submit({...request,j:cancel,handoff:async()=>digest(45)})
 a.equal(hash,cancel.pending().hash)
})
test('2311 LP synthetic receipt requires owner, both transfer deltas, unique event, canonical inclusion and finality',async()=>{
 const s=state()
 for(const v of [P.join(s,W,Q),P.exit(s,50)]){
  const p=ticket(s,v),hash=digest(111),blockHash=digest(333),blockNumber='0x50'
  const join=v.kind==='join',n='0x4'
  const row={chain,nonce:n,controller,hash,tx:p.tx,kind:p.name}
  const event=(address,name,args)=>({address,...P.abi.encodeEventLog(name,args),transactionHash:hash,blockHash})
  const op=event(controller,join?'Joined':'Exited',[account,v.shares,v.amount0,v.amount1,...(join?[]:[v.fee])])
  const moves=P.V.tokens.map((token,i)=>event(token,'Transfer',[...(join?[account,controller]:[controller,account]),i?v.amount1+v.fee:v.amount0]))
  const tx={...p.tx,hash,nonce:n,chainId:EVM(),input:p.tx.data,blockNumber,blockHash}
  function EVM(){return '0x'+chain.toString(16)}
  let logs=[op,...moves],final='0x49'
  const raw=async(m,a)=>({eth_chainId:EVM(),eth_getTransactionByHash:tx,eth_getTransactionReceipt:{...tx,logs,status:'0x1',transactionIndex:'0x0',transactionHash:hash},
   eth_getBlockByNumber:{hash:blockHash,number:a?.[0]==='finalized'?final:a?.[0],transactions:[hash],timestamp:'0x50'}})[m]
  const before=await P.receipt([raw,raw],row)
  a(before.included&&!before.finalized)
  final='0x51'
  const after=await P.receipt([raw,raw],row)
  a(after.finalized);a.equal(after.event.fee,String(v.fee))
  for(const bad of [[op,moves[0]],[op,...moves,op],[op,...moves,moves[1]]]){
   logs=bad
   await a.rejects(P.receipt([raw,raw],row))
  }
  await a.rejects(P.receipt([raw,raw],row,digest(112)),/match/)
 }
})

test('2311 LP exact approvals, joins and exits refresh pricing and stop before the wallet on higher limits',async()=>{
 for(const action of ['WHYPE','USDC','join','exit']){
  const s=state({allowance:action==='WHYPE'?[0n,Q]:action==='USDC'?[W,0n]:[W,Q]})
  const tx=ticket(s,action==='exit'?P.exit(s,50):P.join(s,W,Q))
  const track=[],review=await simulate(s,tx,{},track)
  a.equal(review.name,['WHYPE','USDC'].includes(action)?'approve':action)
  const {quote}=review.fees
  a.equal(quote.chain,chain)
  a.equal(BigInt(quote.limit),BigInt(review.fees.fields.gas))
  a.equal(quote.ceiling,review.fees.worstWei)
  const estimates=track.filter(x=>x.method==='eth_estimateGas')
  a.equal(estimates.length,2)
  for(const {args:[call]} of estimates)for(const key of ['to','from','data'])a.equal(call[key],tx.tx[key])
  const fresh=await simulate(s,tx)
  const higher=await simulate(s,tx,{eth_estimateGas:'0x927c0'})
  const j=journal()()
  let sends=0
  const request={wallet:{},valid:()=>true,j,review,handoff:async(_,r)=>{
   sends++
   const [x]=r.params
   a.equal(x.nonce,review.nonce)
   a.equal(x.to,review.tx.to)
   a.equal(x.data,review.tx.data)
   a.equal(BigInt(x.gas),BigInt(fresh.fees.quote.limit))
   a.equal(BigInt(x.maxFeePerGas||x.gasPrice),BigInt(fresh.fees.quote.maxFee))
   return digest(83)
  }}
  await a.rejects(P.submit({...request,p:higher}),/GAS_REVIEW/)
  for(const q of [{balance:1n},{nonce:'0x2'},{version:20n},{time:0n},{tx:{...tx.tx,to:addr(1)}}]){
   await a.rejects(P.submit({...request,p:{...fresh,...q}}))
  }
  a.equal(sends,0);a(!j.pending())
  await P.submit({...request,p:fresh})
  a.equal(sends,1)
  a.deepEqual(j.pending().fees.review,quote)
 }
})
test('2311 LP receipt reconciles paid gas separately from review, and withholds uncorroborated costs',async t=>{
 const s=state({allowance:[0n,Q]})
 const q=await simulate(s,ticket(s)),p=P.recheck(q,await simulate(s,ticket(s)))
 const j=journal()(),hash=digest(146),blockHash=digest(147),blockNumber='0x50'
 const row={...j.reserve(p),hash}
 const tx={...p.tx,hash,nonce:p.nonce,chainId:'0x'+chain.toString(16),input:p.tx.data,blockNumber,blockHash}
 const event={address:p.tx.to,...P.abi.encodeEventLog('Approval',[account,controller,W]),transactionHash:hash,blockHash}
 const rpc=async(m,a)=>({eth_chainId:tx.chainId,eth_getTransactionByHash:tx,
  eth_getTransactionReceipt:{...tx,logs:[event],status:'0x1',transactionIndex:'0x0',transactionHash:hash},
  eth_getBlockByNumber:{hash:blockHash,number:a?.[0]==='finalized'?blockNumber:a?.[0],transactions:[hash],timestamp:'0x50'}})[m]
 const Fees=require('../../vault/fees234.cjs')
 const unverified=await P.receipt([rpc,rpc],row)
 a.equal(unverified.cost,null)
 // Signature and fee-envelope checks have their own suite. Isolate their result here.
 const evidence={gasUsed:'50000',gasLimit:'65000',effectiveWei:'500000000',capWei:'550000000',chargedWei:'25000000000000',deviation:false}
 const signature=t.mock.method(Fees,'verify',async()=>evidence)
 const result=await P.receipt([rpc,rpc],row)
 a.equal(result.gas.gasUsed,evidence.gasUsed)
 a.equal(result.gas.reviewed,p.fees.review.ceiling)
 a.equal(result.cost,evidence.chargedWei)
 a.equal(BigInt(result.gas.deltaWei),BigInt(result.cost)-BigInt(p.fees.expectedWei))
 a.equal(result.event.amount,String(W))
 signature.mock.mockImplementationOnce(async()=>({...evidence,gasLimit:'66000'}))
 const mismatch=await P.receipt([rpc,rpc],row)
 a.equal(mismatch.gas,null);a.equal(mismatch.cost,null)
})
test('2311 LP tab closed after approval dispatch recovers a pending hash once, then waits for the exact event',async()=>{
 const open=journal(),s=state({allowance:[0n,Q]}),p=await simulate(s,ticket(s))
 const hash=digest(158),blockHash=digest(159),blockNumber='0x50'
 let broadcasts=0
 await a.rejects(P.submit({wallet:{},valid:()=>true,j:open(),review:p,p,handoff:async()=>{
  broadcasts++
  throw Error('tab closed before response')
 }}))
 const row=open().pending()
 a.equal(row.kind,'approve');a.equal(row.hash,null)
 const tx={...p.tx,hash,nonce:p.nonce,chainId:'0x'+chain.toString(16),input:p.tx.data}
 let mined=false,logs=[]
 const raw=(pending=tx)=>async(m,args)=>({eth_chainId:tx.chainId,
  eth_getTransactionByHash:mined?{...tx,blockHash,blockNumber}:pending,
  eth_getTransactionReceipt:mined?{...tx,blockHash,blockNumber,transactionIndex:'0x0',transactionHash:hash,logs,status:'0x1'}:null,
  eth_getBlockByNumber:{hash:blockHash,number:args?.[0]==='finalized'?blockNumber:args?.[0],transactions:[hash],timestamp:'0x50'}})[m]
 for(const other of [null,{...tx,to:controller},{...tx,nonce:'0x3'},{...tx,input:'0x00'}]){
  await a.rejects(P.receipt([raw(),raw(other)],row,hash))
 }
 const recovered=await P.receipt([raw(),raw()],row,hash)
 a(!recovered.included&&!recovered.finalized)
 open().save(recovered)
 a.equal(open().pending().hash,hash)
 await a.rejects(P.submit({wallet:{},valid:()=>true,j:open(),review:p,p,handoff:async()=>{broadcasts++}}),/CHANGED/)
 mined=true
 await a.rejects(P.receipt([raw(),raw()],open().pending()),/APPROVAL/)
 logs=[{address:tx.to,...P.abi.encodeEventLog('Approval',[account,controller,W]),transactionHash:hash,blockHash}]
 const checked=await P.receipt([raw(),raw()],open().pending())
 open().save(checked)
 a(checked.included&&checked.finalized);a.equal(checked.event.amount,String(W))
 a.equal(open().rows().length,1);a(!open().pending());a.equal(broadcasts,1)
})