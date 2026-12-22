'use strict'
// Exact creation bytes, local JSON-RPC only. Refuse an existing chain and every non-Anvil host.
const E=require('../../vault/node_modules/ethers'),{check}=require('./finality.cjs')
const {plan,artifact,runtime}=require('./plan.cjs')
const {verifyEvents}=require('../activation21/events.cjs')
const {config}=require('../../balances/common')
const input=require('./testnet23.json')
const json=o=>JSON.stringify(o,(_,x)=>typeof x==='bigint'?String(x):x,2)
const client=new E.JsonRpcProvider('http://127.0.0.1:18689',undefined,{cacheTimeout:-1})
const call=(method,params=[])=>client.send(method,params)
async function run(){
 const p=plan('testnet',input),from=p.roles.treasury,c=config.testnet
 check(/^anvil/i.test(await call('web3_clientVersion'))&&+(await call('eth_chainId'))===p.chain&&
  (await call('eth_blockNumber'))==='0x0','LOCAL_ONLY')
 const f=n=>require('./out/Atomic.t.sol/'+n+'.json')
 const [deployer]=await client.listAccounts()
 if(process.argv.includes('--wallet')){
  // Local replay, using verified proxy bytecode from a pinned public block, no public signing.
  const T=require('./tokens23.cjs'),{post}=require('../../balances/common')
  const accounts=[c.eWrap,c.eUsdc,...Object.keys(T.code)]
  const slots=[[c.eWrap,'0x38'],[c.eUsdc,'0x38'],[c.eUsdc,'0xce']]
  const rows=await post(c.elysium,[...accounts.map(a=>['eth_getCode',a]),...slots.map(s=>['eth_getStorageAt',...s])]
   .map(([method,...params],id)=>({id,method,params:[...params,'0x23e85cc'],jsonrpc:'2.0'})),undefined,30000)
  for(const [i,[addr,k]] of slots.entries())await call('anvil_setStorageAt',[addr,E.toBeHex(k,32),rows.find(x=>x.id===accounts.length+i).result])
  for(const [id,addr] of accounts.entries())await call('anvil_setCode',[addr,rows.find(x=>x.id===id).result])
  for(const [addr,k,val] of [[c.eWrap,E.toBeHex(BigInt(E.id("eip1967.proxy.admin"))-1n,32),deployer.address],[c.eWrap,T.wrapSlot,T.wrapper],[c.eUsdc,T.beaconSlot,T.beacon],[T.beacon,E.toBeHex(1,32),T.usdc]]){
   await call('anvil_setStorageAt',[addr,k,E.zeroPadValue(val,32)])
  }
 }else for(const [token,d] of [[c.eWrap,18],[c.eUsdc,6]]){
  const t=f('Token'),temp=await new E.ContractFactory(t.abi,t.bytecode.object,deployer).deploy(d)
  await temp.waitForDeployment()
  await call('anvil_setCode',[token,await client.getCode(temp.target)])
 }
 await call('anvil_setCode',[E.getAddress(E.toBeHex(100,20)),f('ArbFixture').deployedBytecode.object])
 await call('anvil_setNonce',[from,E.toQuantity(input.nonce)])
 await call('anvil_setBalance',[from,E.toQuantity(E.parseEther('1'))])
 await call('anvil_impersonateAccount',[from])
 const gas=[],hashes={},history=[]
 const wizard=require('./treasury23.cjs')
 const release=process.argv.includes('--wallet')?wizard.decode(require('fs').readFileSync(__dirname+'/manifest23.json','utf8')):null
 const route=qs=>Promise.all(qs.map(([m,v])=>call(m,v)))
 const providers=[route,qs=>route(qs)] // Same disposable node, not independent public evidence.
 const review=async()=>{
  await call('anvil_mine',['0x42','0x0'])
  await call('anvil_setNextBlockBaseFeePerGas',[E.toQuantity(100000000)])
  await call('evm_mine')
  return wizard.review(release,history,providers)
 }
 try{
  if(process.argv.includes('--browser')){
   check(release,'WALLET_REQUIRED')
   const records=await require('../test/ceremony23.cjs')(release,call)
   for(const hash of records){
    const r=await call('eth_getTransactionReceipt',[hash])
    verifyEvents(p,gas.length,r)
    gas.push(+r.gasUsed);history.push(hash)
   }
  }else for(const a of p.actions){
   const tx={from,data:a.data,value:a.value,nonce:E.toQuantity(a.nonce),gas:'0xe00000',...(a.to?{to:a.to}:{})}
   if(release){
    const verified=await review()
    check(verified.tx.data===tx.data&&verified.tx.nonce===tx.nonce,'WALLET_VIEW')
    Object.assign(tx,verified.tx)
   }
   const h=await call('eth_sendTransaction',[tx]),r=await call('eth_getTransactionReceipt',[h])
   verifyEvents(p,gas.length,r)
   gas.push(+r.gasUsed);history.push(h)
  }
  if(release)check((await review()).complete,'FINALITY')
 }finally{await call('anvil_stopImpersonatingAccount',[from])}
 for(const [key,name] of Object.entries({amm:'AtomicAMM',mandate:'AtomicMandate',proofs:'AtomicProofs'})){
  const code=await client.getCode(p[key])
  hashes[key]=runtime(artifact(name),code)
 }
 const v=new E.Contract(p.amm,artifact('AtomicAMM').abi,client),h=new E.Contract(p.mandate,artifact('AtomicMandate').abi,client)
 check(await v.paused()&&await v.proofs()===p.proofs&&await v.hedgeMandate()===p.mandate&&await h.operator()===E.ZeroAddress&&
  await h.sequence()===1n&&await h.witness()===input.witness&&await h.epoch()===1n,'GENESIS')
 return {scope:'ANVIL_ONLY',planHash:p.planHash,hashes,gas,total:gas.reduce((x,y)=>x+y),
  genesis:{marketId:await h.marketId(),revision:await v.revision(),sequence:await h.sequence(),roleEpoch:await v.roleEpoch()}}
}
run().then(x=>console.log(json(x))).catch(e=>{console.error(String(e.stack).slice(0,400));process.exitCode=1}).finally(()=>client.destroy())
