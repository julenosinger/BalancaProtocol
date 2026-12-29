'use strict'
// Read paths only. No endpoint, addresses of an unverified market, funding or write method.
const E=require('../../vault/node_modules/ethers')
const {route,reconcile}=require('./client.cjs')
const policyHash='f1223bfea882098ff7e69aa9cbf01654991b3ff0eb768252455d67a3a4502891'
const requireThat=(v,message)=>{if(!v)throw Error(message)}
const addr=n=>E.getAddress(E.zeroPadValue(E.toBeHex(n),20))
const same=(a,b)=>E.getAddress(a)===E.getAddress(b)
function validateList(list){
 const x=E.accessListify(list)
 const keys=at=>x.filter(a=>same(a.address,addr(at))).flatMap(a=>a.storageKeys)
 const hype=E.zeroPadValue('0x9f',32)
 for(const at of [0x807,0x80e,0x8f1])requireThat(keys(at).includes(hype),'Missing HYPE read key')
 requireThat(keys(0xe16).length>0,'Missing chunked position declaration')
 return x
}
function hedgeCheck(cfg,first,second,now){
 const sameFields=['market','account','position','openOrders','epoch','sourceBlock','asset']
 requireThat(first.origin==='Info'&&second.origin==='L1Read'&&first.provider!==second.provider,'Hedge sources')
 for(const k of sameFields)requireThat(first[k]!=null&&first[k]===second[k],'Hedge inconsistency')
 requireThat(cfg.chain===99901&&first.asset===159&&first.market===cfg.market&&first.epoch===cfg.epoch&&
  same(first.account,cfg.hedge)&&!cfg.excluded.some(x=>same(x,first.account)),'Hedge identity')
 requireThat(typeof now==='bigint'&&[first,second].every(x=>x.finalized===true&&x.observed<=now&&now-x.observed<=15n&&
   x.pending===false&&x.openOrders===0n&&x.margin>0n&&x.chain===999&&x.position===BigInt(x.position)),'Hedge unverified')
 return {position:first.position,margin:first.margin<second.margin?first.margin:second.margin}
}
function compatibleFee(history,quote,ticket,config,now){
 const side=ticket.message.buy
 const good=history.filter(r=>r.chain===99901&&r.market===config.market&&r.confirmed===true&&
  r.buy===side&&r.policyHash===policyHash&&E.isHexString(r.hash,32))
 requireThat(new Set(good.map(v=>v.hash)).size>=3,'No verified history for this route')
 requireThat(quote.market===config.market&&quote.chain===99901&&quote.policyHash===policyHash&&quote.digest===ticket.digest&&
  quote.validUntil>=now&&ticket.deadline>=now&&quote.fee===BigInt(ticket.message.executorFee)&&
  quote.gasCeiling>0n&&quote.input===ticket.q.input&&ticket.total<=BigInt(ticket.message.maxIn),'Price2312A mismatch')
}
function mainnet(config,abi,sources){
 requireThat(config.chain===99901&&E.isHexString(config.codeHash,32)&&E.isHexString(config.gateHash,32)&&
   same(config.base,'0xbA876237B0F021A6c6D852d6c26E107997cC5E81')&&same(config.usd,'0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65'),'Mainnet only')
 requireThat(sources.length===2&&sources.every(x=>x.origin&&x.rpc)&&sources[0].origin!==sources[1].origin&&
   sources[0].rpc!==sources[1].rpc,'Independent providers')
 const clients=sources.map(s=>route(config,s.rpc,abi))
 const iface=new E.Interface(abi)
 async function identity(){
  const height=Math.min(...await Promise.all(sources.map(s=>s.rpc.getBlockNumber())))
  const ids=await Promise.all(sources.map(async({rpc})=>{
   requireThat(BigInt(await rpc.send('eth_chainId',[]))===99901n,'Network')
   const m=new E.Contract(config.pool,abi,rpc)
   const at={blockTag:height}
   const [block,code,market,gate,hedge]=await Promise.all([rpc.getBlock(height),rpc.getCode(config.pool,height),
    m.market(at),m.gate(at),m.hedge(at)])
   requireThat(block?.hash&&code!=='0x'&&E.keccak256(code)===config.codeHash&&market===config.market&&same(gate,config.gate)&&
    same(hedge,config.hedge)&&E.keccak256(await rpc.getCode(gate,height))===config.gateHash,'Deployment identity')
   const g=new E.Contract(gate,['function epoch() view returns(uint64)','function minimumMarginBps() view returns(uint16)',
    'function account() view returns(address)'],rpc)
   requireThat((await g.epoch(at))===BigInt(config.epoch)&&same(await g.account(at),config.hedge)&&
    (await g.minimumMarginBps(at))===BigInt(config.minimumMarginBps),'Mandate identity')
   return block.hash
  }))
  requireThat(ids[0]===ids[1],'Fork mismatch')
  return height
 }
 async function simulate(tx){
  await identity()
  requireThat(same(tx.to,config.pool)&&BigInt(tx.value||0)===0n,'Call identity')
  const name=iface.parseTransaction({data:tx.data}).name
  requireThat(['join','exit','settle'].includes(name)&&same(tx.from,name==='settle'?config.executor:config.owner),'Route')
  const request={from:tx.from,to:tx.to,data:tx.data,value:'0x0'}
  const rows=await Promise.all(sources.map(async({rpc})=>{
   let accessList=[]
   if(name!=='exit'){
    const discovered=await rpc.send('eth_createAccessList',[request,'latest'])
    requireThat(discovered&&!discovered.error,'No verified declarations')
    accessList=validateList(discovered.accessList)
   }
   const call={...request,accessList}
   await rpc.send('eth_call',[call,'latest'])
   const [estimate,price]=await Promise.all([rpc.send('eth_estimateGas',[call]),rpc.send('eth_gasPrice',[])])
   requireThat(BigInt(estimate)>0n&&BigInt(price)>0n,'GAS_REVIEW')
   return {accessList,units:BigInt(estimate),price:BigInt(price)}
  }))
  requireThat(JSON.stringify(rows[0].accessList)===JSON.stringify(rows[1].accessList),'Declaration mismatch')
  return {request,rows,submissionEnabled:false}
 }
 async function resolve(store,ticket,hash){
  const key=clients[0].key,record=JSON.parse(store.getItem(key)||'null')
  requireThat(record&&(!record.hash||record.hash===hash),'Original order required')
  await identity()
  const [a,b]=await Promise.all(clients.map((c,i)=>c.inspect(ticket,record,hash,sources[i].origin)))
  reconcile(store,key,a,b)
  return a
 }
 return {identity,simulate,resolve}
}
module.exports={mainnet,validateList,hedgeCheck,compatibleFee,policyHash}
