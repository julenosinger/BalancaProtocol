const test=require('node:test'),assert=require('node:assert/strict')
const e=require('./vault/node_modules/ethers')
const P=require('./vault/positions.cjs'),R=require('./vault/recovery.cjs'),C=require('./multi/registry.js')
const user=e.getAddress('0x'+'11'.repeat(20)),market=e.id('domain'),Q=10n**18n
const h={address:'0x'+'22'.repeat(20),values:{account:user,marketId:market,maxAge:300n}}
const c=C.get('testnet')
const account=(t=Date.now()-3000)=>({time:t,assetPositions:[{position:{coin:'HYPE',szi:'-0.40'}}],marginSummary:{accountValue:'4.12345678',totalMarginUsed:'1'}})
const guard={sequence:4n,active:e.ZeroHash,lastObservation:0n,roleEpoch:1n}
function source({id=998,coin='HYPE',lots=-40,age=1500,reorg=false,dp=2}={}){
 const coder=e.AbiCoder.defaultAbiCoder()
 const block={hash:e.id('block'),number:'0x2',timestamp:e.toQuantity(Math.floor((Date.now()-age)/1000))}
 return async (method,[req,tag])=>{
  if(method==='eth_chainId')return e.toQuantity(id)
  if(method==='eth_getBlockByNumber')return req==='latest'||!reorg?block:{...block,hash:e.id('replaced')}
  assert.equal(method,'eth_call')
  assert.equal(tag,block.number)
  const n=id===998?135:159
  switch(BigInt(req.to)){
   case 0x80an:assert.equal(req.data,coder.encode(['uint32'],[n]));return coder.encode(['tuple(string,uint32,uint8,uint8,bool)'],[[coin,0,dp,20,false]])
   case 0x800n:assert.equal(req.data,coder.encode(['address','uint16'],[user,n]));return coder.encode(['int64','uint64','int64','uint32','bool'],[lots,0,0,1,false])
   case 0x80fn:assert.equal(req.data,coder.encode(['uint32','address'],[0,user]));return coder.encode(['int64','uint64','uint64','int64'],[3500000,1000000,0,0])
   default:assert.fail('Unknown precompile')
  }
 }
}
const info=()=>P.capture(c,async(url,q)=>{
 assert.equal(url,c.infoURL);assert.equal(q.user,user)
 return q.type==='openOrders'?[]:account(Date.now()-4000)
},user)
test('HYPE observations use the correct market, account, timestamp and 18/6 precision across four networks',async()=>{
 for(const key of ['testnet','mainnet','hyperevm-testnet','hyperevm-mainnet']){
  const net=C.get(key),id=net.env==='testnet'?998:999
  const x=await P.native(net,source({id}),user)
  assert.equal(x.position,-4n*Q/10n);assert.equal(x.free,2500000n)
 }
 assert.equal((await info()).free,3123456n)
 await assert.rejects(P.native(C.get('arc-testnet'),source(),user),/mapping/)
})
test('positions reject cross-network evidence, reorg, old blocks, wrong instrument and scale',async()=>{
 for(const o of [{id:999},{reorg:true},{age:30000},{coin:'ETH'},{dp:3}]){
  await assert.rejects(P.native(c,source(o),user))
 }
 await assert.rejects(P.native(c,async()=>{throw Error('offline')},user),/offline/)
})
test('zero is a confirmed observation, never a missing, stale or contradictory response',async()=>{
 const data=account(),row=data.assetPositions[0]
 for(const x of [null,{},account(Date.now()-18000),account(Date.now()+9000),{...data,assetPositions:[row,row]},
  {...data,assetPositions:[{position:{coin:'HYPE'}}]},{...data,assetPositions:[],marginSummary:{...data.marginSummary,totalNtlPos:'50'}}]){
  assert.throws(()=>P.accountState(x,'HYPE'))
 }
 assert.equal(P.accountState({...data,assetPositions:[]},'HYPE').position,0n)
 await assert.rejects(P.capture(c,async(_,q)=>q.type==='openOrders'?[{}]:data,user),/outstanding/)
})
test('two independent sources encode distinct evidence with the conservative margin and one signed size',async()=>{
 const input={c,h,guard,info:await info()}
 const a=P.observation(input)
 const first={user,market,next:5n,size:-4n*Q/10n,observedAt:a.args[0][5],evidence:a.args[0][6]}
 const l1=await P.native(c,source(),user)
 const b=P.observation({...input,first,l1})
 assert.equal(b.args[0],first.evidence)
 assert.equal(b.args[1][4],2500000n)
 assert.notEqual(b.args[1][6],first.evidence)
 const iface=new e.Interface(require('./vault/HedgeMandate.abi.json'))
 for(const [method,x] of [['attestPosition',a],['reconcilePosition',b]])assert.match(iface.encodeFunctionData(method,x.args),/^0x/)
 for(const change of [{l1:{...l1,user:h.address}},{l1:{...l1,position:0n}},{l1:input.info},{first:{...first,next:4n}},
   {guard:{...guard,active:e.id('pending')}},{guard:{...guard,lastObservation:BigInt(Math.floor(Date.now()/1000))}}]){
  assert.throws(()=>P.observation({...input,first,l1,...change}))
 }
})
test('drift and protection age are independent. Expired exchange data stops displaying a current result',()=>{
 const t=Date.now(),x={marginFresh:true,nativeAligned:true,positionAt:BigInt(Math.floor(t/1000)),maxAge:300n}
 const state=(p,now=t)=>P.status(x,{position:-Q},{position:p,observedAt:t},now)
 assert.equal(state(0n).delta,Q);assert.match(state(0n).label,/Divergent/)
 assert.equal(state(-Q).matches,true)
 assert.equal(state(-Q,t+15000).delta,null)
 assert.equal(state(-Q,t+301000).valid,false)
 assert.equal(P.status({...x,nativeAligned:false},{position:0n},null).valid,false)
})
test('only paused recovery separates a verified terminal fill from unrelated position drift',()=>{
 const cloid=e.id('order'),order={oid:42,cloid,coin:'HYPE',side:'A',origSz:'1',sz:'0.5',timestamp:1000}
 const opts={cloid,position:-Q,pending:-Q,dp:18,proposedAt:1n,result:{status:'order',order:{order,status:'canceled'}},
  core:{coin:'HYPE',orders:[],position:0n,rows:[{oid:42,tid:1,time:1001,side:'A',coin:'HYPE',sz:'0.5',fee:'0.05',feeToken:'USDC'}]}}
 assert.throws(()=>R.reconcile(opts))
 const proof=R.reconcile({...opts,quarantine:true})
 assert.equal(proof.fill,-Q/2n);assert.equal(proof.positionDrift,3n*Q/2n)
 for(const change of [{result:{status:'unknownOid'}},{core:{...opts.core,rows:[]}},{core:{...opts.core,orders:[{oid:123}]}}])
  assert.throws(()=>R.reconcile({...opts,quarantine:true,...change}))
})
test('only a reduction can exceed an already breached cap and the one percent price limit is retained',()=>{
 const opts={guard:{marginFresh:true,maxPosition:10n*Q,maxResidual:Q,minMargin:1n,marginDeficit:true,day:0n,dailyUsed:0n,dailyLimit:3n*Q},
  core:{position:-15n*Q,orders:[],bid:99n,ask:101n,mark:101n,oracle:100n,lot:Q,margin:0n},reported:{position:-15n*Q},
  limit:3n*Q,progressive:true,base:Q,qty:Q,proposing:true,time:10}
 assert.equal(R.decision(opts),Q)
 assert.throws(()=>R.decision({...opts,core:{...opts.core,mark:102n}}),/1%/)
 assert.throws(()=>R.decision({...opts,base:20n*Q}))
})
