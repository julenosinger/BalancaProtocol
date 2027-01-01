'use strict'
// Offline preflight only. Never imports a subject Worker, reads signing
// material, produces a tape, alters approval pins, or sends a request.
// Incoming digests identify bytes only; external provenance and approval
// remain separate checks. Log counts only, never a case or RPC payload.
const path=require('node:path'),{isDeepStrictEqual:same}=require('node:util')
const {createRequire}=require('node:module')
const {AbiCoder,id,keccak256,getAddress,toQuantity}=require('../../../vault/node_modules/ethers')
const {PIN,manifest,check,sha,json,read}=require('../audit/seal.cjs')
const {fields,match,source}=require('../private-vector.cjs')
const {reconstruct}=require('../private-reference.cjs')
const {decimal,minutes}=require('../../lab/role-oracle.cjs')
const cfg=require('../../live239/release.json')
const token=require('../../v5/tokens23.cjs').resolve(99901)
const abi=AbiCoder.defaultAbiCoder(),digest=x=>sha(JSON.stringify(x))
const max=(a,b)=>a>b?a:b
const sum=(list,key)=>list.reduce((s,v)=>s+BigInt(v[key]),0n)
const ceil=(n,d)=>(n+d-1n)/d
const isPin=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)&&!/^0+$/.test(s)
const pinArchive={
 12:'424003e2d08dcb0cacf9458fe7b3075316b50e3a6e61e3f98b92bf74ff2f43c4',
 // PublicNode + dRPC, job 164008789359: 166 archive and 54 live reads.
 15:'bbd5ba7a1bf6628f0eaec6e160f2e2697b1b6ae0f9b7887c53826fb33b20ed1c'
}
function archive(bytes){
 const rows=json(bytes)
 check(Array.isArray(rows)&&sha(bytes)===pinArchive[rows.length],'ARCHIVE')
 return rows
}
function single(rows){
 check(rows.length&&rows.every(x=>same(x,rows[0])),'CONFLICT')
 return rows[0]
}
function decode(types,data){
 const xs=abi.decode(types,data)
 check(abi.encode(types,xs)===data.toLowerCase(),'ABI')
 return xs
}
function parse(c,ref){
 const bySource=new Map(),info=new Map()
 for(const [i,row] of c.tape.entries()){
  if(row.status!==200)continue
  const witness=ref.responses[i]
  if(row.source.startsWith('HYPER_INFO')){
   info.set(row.requestHash,{value:row.body,received:witness.received})
   continue
  }
  const {requests}=witness
  check(digest([row.source,requests])===row.requestHash,'REQUEST')
  const replies=[].concat(row.body)
  check(replies.length===requests.length&&replies.length>0,'BATCH')
  if(!bySource.has(row.source))bySource.set(row.source,[])
  for(const [j,[method,params]] of requests.entries()){
   const r=replies[j]
   check(r.jsonrpc==='2.0'&&!r.error&&r.result!=null,'RPC')
   bySource.get(row.source).push({method,params,result:r.result})
  }
 }
 const source=c.chain===99901?'HYPER_INFO':'HYPER_INFO_TEST'
 const query=q=>{
  const x=info.get(digest([source,q]))
  check(x&&ref.completed>=x.received&&ref.completed-x.received<15000,'STALE_INFO')
  return x.value
 }
 return {bySource,query}
}
// Independent integer accounting over the two authenticated, pre-recycle
// histories. No import of Price2312A, coverage, ledger or the fee table.
function prices(rows,gasPrice,balance){
 const cap=719940000000000n,unwrap=60000000000000n,net=2960000000000000n
 const convert=n=>ceil(n*320000n,net)
 check(gasPrice>0n&&gasPrice<=507000000n&&BigInt(balance.nonce)===BigInt(rows.length),'FEE_STATE')
 const history=rows.filter(v=>v.kind==='unwrap'),sides=[false,true].map(side=>rows.filter(v=>v.kind==='settle'&&v.buy===side))
 const withdrawn=sum(history,'amount'),native=4000000000000000n+withdrawn-sum(rows,'cost')
 check(history.length&&sides[0].length+sides[1].length+history.length===rows.length&&
   native===BigInt(balance.native)&&sum(sides[0],'fee')-withdrawn===BigInt(balance.whype)&&
   sum(sides[1],'fee')===BigInt(balance.usdc)&&native>=cap+unwrap+840000000000000n,'FEE_BALANCE')
 const quotes=sides.map((side,buy)=>{
  const last=side.slice(-3)
  check(last.length===3,'SAMPLE')
  const basis=last.map(r=>BigInt(r.limit)*20n/23n)
  const gas=last.map(r=>BigInt(r.gas))
  const usage=gas.map((n,j)=>ceil(1000000n*n,basis[j]))
  const low=usage.reduce((a,b)=>a<b?a:b),high=usage.reduce(max)
  const factor=high-low>10000n?max(1000000n,high):high
  const cost=gasPrice*max(gas.reduce(max),ceil(factor*basis.reduce(max),1000000n))
  const paid=sum(side,'cost')+(buy?0n:sum(history,'cost'))
  const fees=sum(side,'fee'),cover=n=>buy?convert(n):n+unwrap
  check(cost<=cap&&cover(paid)<=fees,'PRIOR_DEFICIT')
  const fee=max(cover(paid+cap)-fees,buy?convert(cost):cost+gasPrice*history.map(x=>BigInt(x.gas)).reduce(max))
  check(fee<=BigInt(cfg.executorFeeCaps[buy])&&cover(cost)<=BigInt(cfg.executorFeeCaps[buy]),'FEE_CAP')
  if(buy&&fees+fee>=320000n)check(paid+cap<=net,'BATCH')
  return [String(fee),String(cost)]
 })
 const [[feeSell,gasSell],[feeBuy,gasBuy]]=quotes
 return {feeSell,feeBuy,gasSell,gasBuy}
}
// The two origins must each confirm the selected height after the code
// reads and again after gas. The archived receipt anchor cannot stand in
// for any of these checks even if its block happens to equal the head.
function feeAnchors(s,tag){
 const indices=(method,pred=()=>true)=>s.flatMap(({method:m,params:p},i)=>m===method&&pred(p)?[i]:[])
 const chain=indices('eth_chainId'),gas=indices('eth_gasPrice'),head=indices('eth_blockNumber')
 check([chain,gas,head].every(list=>list.length===1&&s[list[0]].params.length===0)&&
  BigInt(s[chain[0]].result)===99901n,'FEE_CHAIN')
 const reads=indices('eth_getBlockByNumber',p=>p.length===2&&p[0]===tag&&p[1]===false).filter(i=>i>head[0])
 const code=indices('eth_getCode'),nonce=indices('eth_getTransactionCount')
 check(reads.length===3&&chain[0]<code[0]&&reads[0]<code[0]&&code.at(-1)<reads[1]&&
  reads[1]<nonce[0]&&nonce.at(-1)<gas[0]&&gas[0]<reads[2],'FEE_SEQUENCE')
 const h=single(reads.map(i=>{
  const {number,hash,parentHash,timestamp,baseFeePerGas}=s[i].result
  return {number,hash,parentHash,timestamp,baseFeePerGas}
 }))
 check(h.number===tag&&[h.hash,h.parentHash].every(x=>/^0x[0-9a-f]{64}$/i.test(x)&&BigInt(x)>0n)&&
  h.hash.toLowerCase()!==h.parentHash.toLowerCase(),'FEE_HEAD')
 return h
}
function fees(bySource,rows,now){
 const sources=['PUBLICNODE','DRPC'].map(k=>bySource.get(k))
 const number=Math.min(...sources.map(s=>Number(BigInt(single(s.filter(v=>v.method==='eth_blockNumber').map(v=>v.result))))))
 const tag=toQuantity(number),last=rows.at(-1)
 const evidence=sources.map(s=>{
  const one=(m,pred)=>single(s.filter(r=>r.method===m&&pred(r.params)).map(r=>r.result))
  const block=n=>single(s.filter(r=>r.method==='eth_getBlockByNumber'&&r.params[0]===n&&r.params[1]===false)
   .map(({result:r})=>({number:r.number,hash:r.hash,timestamp:r.timestamp,baseFeePerGas:r.baseFeePerGas})))
  const h=feeAnchors(s,tag),final=block('finalized')
  check(Number(final.number)>=last.block&&number>=last.block&&s.slice(0,s.findIndex(r=>r.method==='eth_blockNumber')).some(r=>r.method==='eth_getBlockByNumber'&&
     r.params[0]===toQuantity(last.block)&&r.params[1]===false&&r.result?.number===toQuantity(last.block))&&
    block(toQuantity(last.block)).hash===last.blockHash&&
    h.number===tag&&+h.timestamp*1000<=now&&now-+h.timestamp*1000<15000,'FEE_ANCHOR')
  const address=(a,b)=>getAddress(a)===getAddress(b)
  const call=(to,data)=>one('eth_call',([arg,n])=>n===tag&&address(arg.to,to)&&arg.data===data)
  const names=[...cfg.tokens,token.wrapper,token.beacon,token.usdc,cfg.amm,cfg.mandate,cfg.proofs,cfg.router,cfg.implementation]
  const hashes=[...cfg.tokensHash,token.code[token.wrapper],token.code[token.beacon],token.code[token.usdc],
    cfg.expected.amm,cfg.expected.mandate,cfg.expected.proofs,cfg.codeHash,cfg.implementationHash]
  for(const [j,addr] of names.entries())check(keccak256(one('eth_getCode',([a,t])=>address(a,addr)&&t===tag))===hashes[j],'CODE')
  for(const [j,slot,want] of [[0,token.wrapSlot,token.wrapper],[1,token.beaconSlot,token.beacon]])
   check(BigInt(one('eth_getStorageAt',([a,k,t])=>address(a,cfg.tokens[j])&&k===slot&&t===tag))===BigInt(want),'SLOT')
  check(BigInt(call(token.beacon,'0x5c60da1b'))===BigInt(token.usdc),'BEACON')
  const owner=cfg.executor
  const nonce=single([tag,'pending','latest'].map(k=>BigInt(one('eth_getTransactionCount',([a,t])=>address(a,owner)&&t===k))))
  const native=BigInt(one('eth_getBalance',([a,t])=>address(a,owner)&&t===tag))
  const [whype,usdc]=cfg.tokens.map(a=>decode(['uint256'],call(a,'0x70a08231'+owner.slice(2).toLowerCase().padStart(64,'0')))[0])
  return {hash:h.hash,parent:h.parentHash,time:h.timestamp,base:BigInt(h.baseFeePerGas),balance:{nonce,native,whype,usdc}}
 })
 const {base,balance}=single(evidence)
 const rates=sources.map(s=>BigInt(single(s.filter(x=>x.method==='eth_gasPrice').map(x=>x.result))))
 check(base>0n&&rates.every(n=>n>0n),'PRICE')
 return {blockNumber:number,...prices(rows,rates.reduce(max,base),balance)}
}

// Decode both direct native reads and the atomic Multicall3 form. Never
// take a price, free margin, or side of book from the expected projection.
function hyper(rows,account,index,now){
 const chain=index===159?999n:998n
 const multi='0xca11bde05977b3631167028862be2a173976ca11'
 const headers=rows.filter(r=>r.method==='eth_getBlockByNumber'&&r.params[1]===false)
 const calls=rows.filter(r=>r.method==='eth_call')
 const aggregate=calls.filter(r=>r.params[0].to.toLowerCase()===multi)
 let replies,header
 const sealed=tag=>single(headers.filter(x=>x.params[0]===tag).map(({result:r})=>({number:r.number,hash:r.hash,timestamp:r.timestamp,parentHash:r.parentHash,baseFeePerGas:r.baseFeePerGas})))
 if(aggregate.length){
  const x=single(aggregate),request=x.params[0].data
  check(x.params[1]==='latest'&&request.slice(0,10)===id('aggregate((address,bytes)[])').slice(0,10),'MULTI')
  const [args]=decode(['tuple(address,bytes)[]'],'0x'+request.slice(10))
  const [n,result]=decode(['uint256','bytes[]'],x.result)
  check(n>1n&&args.length===8&&result.length===8,'MULTI')
  const tag=toQuantity(n-1n)
  header=sealed(tag)
  const code=single(rows.filter(x=>x.method==='eth_getCode'&&x.params[0].toLowerCase()===multi&&x.params[1]===tag).map(x=>x.result))
  check(keccak256(code)==='0xd5c15df687b16f2ff992fc8d767b4216323184a2bbc6ee2f9c398c318e770891','MULTI_CODE')
  for(const [j,key] of ['getCurrentBlockTimestamp','getChainId','getLastBlockHash'].entries())
   check(args[j][0].toLowerCase()===multi&&args[j][1]===id(key+'()').slice(0,10),'MULTI_INPUT')
  check(BigInt(result[1])===chain&&result[2]===header.hash&&header.number===tag&&
    BigInt(result[0])>=BigInt(header.timestamp)&&BigInt(result[0])*1000n<=BigInt(now),'MULTI_HEADER')
  replies=args.slice(3).map(([to,data],j)=>({to,data,result:result[j+3]}))
 }else{
  header=sealed('latest')
  check(same(header,sealed(header.number)),'HYPER_FORK')
  replies=calls.filter(x=>x.params[1]===header.number).map(x=>({...x.params[0],result:x.result}))
 }
 const quantity=s=>typeof s==='string'&&/^0x(?:0|[1-9a-f][0-9a-f]*)$/.test(s)
 const validHash=s=>typeof s==='string'&&/^0x[0-9a-f]{64}$/i.test(s)&&BigInt(s)>0n
 check(quantity(header.number)&&header.number!=='0x0'&&quantity(header.timestamp)&&
  validHash(header.parentHash)&&validHash(header.hash)&&
  (header.baseFeePerGas===undefined||quantity(header.baseFeePerGas)),'HYPER_HEADER')
 const stamp=Number(BigInt(header.timestamp))*1000
 check(Number.isSafeInteger(stamp)&&stamp<=now&&now-stamp<15000&&
  BigInt(single(rows.filter(x=>x.method==='eth_chainId').map(x=>x.result)))===chain,'HYPER_TIME')
 const read=(address,types,input,output)=>{
  const data=abi.encode(types,input)
  return decode(output,single(replies.filter(x=>BigInt(x.to)===BigInt(address)&&x.data===data).map(x=>x.result)))
 }
 const [meta]=read(0x80a,['uint32'],[index],['tuple(string,uint32,uint8,uint8,bool)'])
 check(meta[0]==='HYPE'&&meta[2]===2n,'META')
 const [lots]=read(0x800,['address','uint16'],[account,index],['int64','uint64','int64','uint32','bool'])
 const [equity,used]=read(0x80f,['uint32','address'],[0,account],['int64','uint64','uint64','int64'])
 const [mark,oracle]=[0x806,0x807].map(k=>read(k,['uint32'],[index],['uint64'])[0]*100000000000000n)
 check(mark>0n&&oracle>0n,'PRICE')
 return {mark:String(mark),oracle:String(oracle),hash:header.hash,position:String(lots*10n**16n),margin:String(max(0n,equity-used))}
}
function market(i,raw,p,now){
 const {query,bySource}=raw,main=p.chain===99901,index=main?159:135
 const user=i===3?require('../../controlled/post-config.cjs').pins.account:p.roles.account
 const h=hyper(bySource.get(main?'HYPER_EVM':'HYPER_EVM_TEST'),user,index,now)
 const [meta,ctx]=query({type:'metaAndAssetCtxs'})
 check(meta.universe[index].name==='HYPE'&&!meta.universe[index].isDelisted,'ASSET')
 const mark=String(decimal(ctx[index].markPx)),oracle=String(decimal(ctx[index].oraclePx))
 const prices={mark,oracle,externalMark:h.mark,externalOracle:h.oracle,hash:h.hash}
 const book=query({type:'l2Book',coin:'HYPE'})
 check(book.coin==='HYPE'&&Number.isSafeInteger(book.time)&&book.time<=now&&now-book.time<15000&&book.levels.length===2,'BOOK')
 for(const [side,levels] of book.levels.entries()){
  check(Array.isArray(levels)&&levels.length>0&&levels.length<=20,side?'EMPTY_ASK':'EMPTY_BID')
  for(const [j,v] of levels.entries())check(decimal(v.px)>0n&&decimal(v.sz)>0n&&
    (!j||(decimal(v.px)-decimal(levels[j-1].px))*(side?1n:-1n)>0n),'BOOK')
 }
 const [bids,asks]=book.levels.map(x=>[{price:String(decimal(x[0].px))}])
 check(BigInt(bids[0].price)<BigInt(asks[0].price),'BOOK')
 const state=query({type:'clearinghouseState',user}),orders=query({type:'openOrders',user})
 const positions=state.assetPositions.filter(x=>x.position.coin==='HYPE')
 check(positions.length<=1&&Array.isArray(orders)&&!orders.length&&Number.isSafeInteger(state.time)&&
    now>=state.time&&now-state.time<15000,'ACCOUNT')
 const position=String(decimal(positions[0]?.position.szi??'0'))
 const used=decimal(state.marginSummary.totalMarginUsed)
 const margin=String(max(0n,decimal(state.marginSummary.accountValue)-used)/10n**12n)
 check(used>=0n&&position===h.position&&margin===h.margin,'MARGIN')
 if(i===0||i===3)return {tape:{context:{mark,oracle},external:h,book:{bids,asks}}}
 const bars=query({type:'candleSnapshot',req:{coin:'HYPE',interval:'1m',startTime:-360000,endTime:-1}})
 const end=Math.floor(now/60000)*60000
 minutes(bars.filter(x=>x.t>=end-360000&&x.t<end).sort((a,b)=>a.t-b.t),end,now)
 if(i===4)return {market:{prices}}
 const heads=[...bySource.entries()].filter(([source])=>!source.startsWith('HYPER_')).flatMap(([,rows])=>
   rows.filter(x=>x.method==='eth_getBlockByNumber'&&x.params[0]==='latest'&&x.params[1]===false)
   .map(x=>({number:x.result.number,hash:x.result.hash})))
 return {block:single(heads),prices,info:{position,margin},l1Read:h}
}
function reviewPlan(){
 // Only the pinned repository derivative is evaluated. In particular 04,
 // 10 and 12 retain their exact legacy Testnet dry-run environment.
 const file=require.resolve('../audit/plan.cjs')
 const m={exports:{}}
 new Function('module','require',source().plan)(m,createRequire(file))
 return m.exports
}
function preflight(root,readers,specPin,refPin){
 check(path.isAbsolute(root)&&path.isAbsolute(readers),'PATH')
 check(isPin(specPin)&&isPin(refPin)&&refPin!==specPin,'INPUT_PINS')
 return project(root,read(readers,'archive02.json'),read(root,'exec-spec.json',specPin),
  read(root,'reference-2312a.json',refPin))
}
// Same projection for draft bytes and the later sealed session. No files
// are staged as an approved plan to check financial consistency.
function project(root,archiveBytes,spec,reference){
 const specPin=sha(spec)
 const plan=reviewPlan()
 const m=manifest(read(root,'expected-modules.json'))
 const t=plan.topology(read(root,'topology.json'))
 const cases=plan.validate(json(spec),m,t)
 const ref=json(reference)
 check(ref.spec===specPin,'SPEC')
 match(cases,ref,PIN)
 const rows=archive(archiveBytes)
 const plans=require('../../v5/runtime234.cjs').plans()
 const {pinned}=require('../../v5/releases234.cjs')
 let count=0
 for(const [i,c] of cases.entries()){
  const r=ref.cases[i],raw=parse(c,r),p=plans[c.chain===99901?'mainnet':'testnet']
  const value=i===1?fees(raw.bySource,rows,r.completed):i===2||i===5?
    reconstruct(p,pinned(c.chain,p).finalized,raw.bySource,r.completed):market(i,raw,p,r.completed)
  const result=fields(i).map(k=>[k,k.split('.').reduce((v,key)=>v[key],value)])
  check(same(result,r.output)&&digest(result)===c.expect.digest,'INDEPENDENT_PROJECTION')
  count+=result.length
 }
 return {cases:14,fields:count,approved:false,privateHandlersExecuted:0,certified:0,deploymentAllowed:false}
}
module.exports={preflight,project,prices,archive,fees,hyper,reviewPlan,feeAnchors}
if(require.main===module){
 try{
  check(process.argv.length===6,'ARGS')
  const v=preflight(...process.argv.slice(2))
  console.log('READERS_2312A INDEPENDENT_CASES='+v.cases+' FIELDS='+v.fields+' APPROVED=0 HANDLERS=0 CERTIFIED=0')
 }catch(e){
  const label=/^[A-Z_0-9]{2,35}$/.test(e.message)?e.message:'INVALID_EVIDENCE'
  console.error('READERS_2312A INTAKE_STOP '+label)
  process.exitCode=1
 }
}