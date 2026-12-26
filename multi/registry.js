const ChainRegistry=(()=>{
 const {config,check,post,uint,display,validAddress,fresh}=typeof module==='object'?require('../balances/common'):BalanceData
 const gateway={
  testnet:['0x0077777d7EBA4688BDeF3E311b846F25870A19B9','0x0022222ABE238Cc2C7Bb1f21003F0a260052475B'],
  mainnet:['0x77777777Dcc4d5A8B6E418Fd04D8997ef11000eE','0x2222222d7164433c4C09B0b0D809a9b52C04C205']
 }
 const chains={}
 for(const [env,c] of Object.entries(config)){
  const test=env==='testnet', name=test?'Testnet':'Mainnet'
  function add(family,chain,rpcURL,explorer,usdc,domain){
   const key=family==='Elysium'?env:family.toLowerCase()+'-'+env
   const [wallet,minter]=domain?gateway[env]:[null,null]
   chains[key]=Object.freeze({key,env,name,family,chain,rpcURL,explorer,usdc,domain,wallet,minter,
    symbol:family==='Arc'?'USDC':'HYPE',decimals:18,usdcDecimals:6,wrapped:domain?null:c.eWrap,
    infoURL:c.core,gateway:c.gateway.replace('/balances',''),l1Read:domain===19,el1Read:false,
    status:'verify on read',capabilities:Object.freeze({gateway:!!domain,book:key==='testnet',simulation:true})})
  }
  add('Elysium',c.chain,c.elysium,'https://elysium.kinetiq.xyz/'+(test?'testnet-':'')+'explorer',c.eUsdc,null)
  add('HyperEVM',c.hyperChain,c.hyper,test?'https://testnet.purrsec.com':'https://hyperevmscan.io',c.hUsdc,19)
  add('Arc',test?5042002:5042,'https://rpc.'+env+'.arc.io',test?'https://explorer.testnet.arc.io':'https://explorer.arc.io','0x3600000000000000000000000000000000000000',26)
 }
 Object.freeze(chains)
 const get=key=>{check(Object.hasOwn(chains,key),'Unknown network');return chains[key]}
 let id=0
 const reads=typeof module==='object'?require('./reads'):RpcReads
 const browser=reads.create(post)
 // Short, bounded display reads must not queue behind the entire V5 verifier.
 // The execution path retains its own canonical snapshot and provider policy.
 const balancesOnly=reads.create(post,{capacity:1,spacing:260,timeout:2900})
 function rpc(c,signal,request=post,category='interactive'){
  check(get(c.key)===c,'Unknown network')
  if(request===post&&(category==='wallet'||category==='wallet-backup')){
   check(c.family==='Elysium'&&(category==='wallet'||c.chain===99901),'Unknown balance source')
   const source=category==='wallet'?c:{...c,rpcURL:'https://elysium-rpc.publicnode.com'}
   return balancesOnly(source,signal,'index')
  }
  if(request===post)return (typeof window==='undefined'?reads.create(post):browser)(c,signal,category)
  return async(method,params=[])=>{
   const n=++id
   const r=await request(c.rpcURL,{id:n,jsonrpc:'2.0',method,params},signal)
   check(!signal?.aborted&&r?.jsonrpc==='2.0'&&r.id===n&&!r.error&&Object.hasOwn(r,'result'),'RPC rejected '+method)
   return r.result
  }
 }
 async function block(c,call){
  const [id,b]=await Promise.all([call('eth_chainId'),call('eth_getBlockByNumber',['latest',false])])
  check(uint(id)===BigInt(c.chain),'Wrong RPC network')
  const time=Number(uint(b.timestamp))*1000,height=Number(uint(b.number))
  check(Number.isSafeInteger(height)&&height>0&&fresh(time,Date.now())&&uint(b.hash,true)>0n,'Invalid or stale block')
  return {time,height,tag:b.number,hash:b.hash,chain:c.chain}
 }
 async function asset(c,call,owner,b,token=c.usdc){
  check(validAddress(owner)&&[c.usdc,c.wrapped].includes(token)&&validAddress(token),'Invalid token or address')
  const read=data=>call('eth_call',[{to:token,data},b.tag])
  const [code,decimals,symbol,amount]=await Promise.all([call('eth_getCode',[token,b.tag]),read('0x313ce567'),read('0x95d89b41'),read('0x70a08231'+owner.slice(2).padStart(64,'0'))])
  const usdc=token===c.usdc
  check(/^0x(?:[a-f0-9]{2})+$/i.test(code)&&!/^0x0+$/i.test(code)&&uint(decimals,true)===(usdc?6n:18n),'Invalid contract or decimals')
  const expected='0x'+'20'.padStart(64,'0')+(usdc?'4':'5').padStart(64,'0')+(usdc?'55534443':'5748595045').padEnd(64,'0')
  check(symbol.toLowerCase()===expected,'Wrong token symbol')
  return uint(amount,true)
 }
 async function balances(c,owner,call){
  const b=await block(c,call)
  const [gas,usdc,wrapped]=await Promise.all([call('eth_getBalance',[owner,b.tag]),asset(c,call,owner,b),c.wrapped?asset(c,call,owner,b,c.wrapped):null])
  const native=uint(gas)
  if(c.family==='Arc')check(native/10n**12n===usdc,'Inconsistent Arc USDC views')
  check(fresh(b.time,Date.now()),'Stale snapshot')
  return {...b,native,usdc,wrapped}
 }
 async function network(c,address,signal){
  const call=rpc(c,signal)
  const b=await block(c,call)
  const balance=address?display(uint(await call('eth_getBalance',[address,b.tag])),18):null
  return {...b,balance}
 }
 async function switchChain(c,p){
  check(p?.request,'No browser wallet')
  const chainId='0x'+c.chain.toString(16)
  const select=()=>p.request({method:'wallet_switchEthereumChain',params:[{chainId}]})
  try{await select()}catch(e){
   if(e.code!==4902)throw e
   await p.request({method:'wallet_addEthereumChain',params:[{chainId,chainName:c.family+' '+c.name,
    rpcUrls:[c.rpcURL],blockExplorerUrls:[c.explorer],nativeCurrency:{name:c.symbol,symbol:c.symbol,decimals:c.decimals}}]})
   await select()
  }
  check(uint(await p.request({method:'eth_chainId'}))===BigInt(c.chain),'Wrong wallet network')
 }
 async function l1(c,assetName,signal,request=post){
  check(c.l1Read&&get(c.key)===c,'L1Read requires HyperEVM')
  const call=rpc(c,signal,request)
  const meta=await request(c.infoURL,{type:'meta'},signal)
  const matches=meta.universe.filter(m=>m.name===assetName&&!m.isDelisted)
  check(matches.length===1,'Ambiguous market')
  const index=meta.universe.indexOf(matches[0]),d=matches[0].szDecimals
  check(Number.isInteger(d)&&d>=0&&d<=6,'Invalid scale')
  const b=await block(c,call)
  async function price(id){
   const raw=uint(await call('eth_call',[{to:'0x'+id.padStart(40,'0'),data:'0x'+index.toString(16).padStart(64,'0')},b.tag]),true)
   check(raw>0n&&raw<2n**64n,'Invalid L1Read value')
   return raw*10n**BigInt(12+d)
  }
  const [oracle,mark]=await Promise.all([price('807'),price('806')])
  check(fresh(b.time,Date.now()),'Expired L1Read')
  return {...b,source:'HyperEVM L1Read',asset:assetName,index,oracle,mark}
 }
 return {chains,get,rpc,block,asset,balances,network,switchChain,l1}
})()
if(typeof module==='object')module.exports=ChainRegistry
