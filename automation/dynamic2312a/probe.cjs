'use strict'
// Public, read-only chain capability check. No signed payloads, wallet, or fallback to other chains.
const E=require('../../vault/node_modules/ethers')
const {spawn}=require('node:child_process')
const fs=require('node:fs')
const wait=n=>new Promise(r=>setTimeout(r,n))
const rpc=['https://elysium-rpc.publicnode.com','https://elysium.drpc.org','https://rpc.elysium.kinetiq.xyz']
const address=n=>E.getAddress(E.zeroPadValue(E.toBeHex(n),20))
const encode=(t,v)=>E.AbiCoder.defaultAbiCoder().encode(t,v)
const selector=s=>E.id(s).slice(0,10)
const hype=encode(['uint32'],[159])
const checks=[
 ['status',0xe15,selector('status()'),8],
 ['height',0x809,'0x',1],
 ['oracleCost',0xe15,selector('readCost(address,uint64,uint64)')+encode(['address','uint64','uint64'],[address(0x807),32,32]).slice(2),2],
 ['requireLive',0xe15,selector('requireLive(uint64)')+encode(['uint64'],[2000]).slice(2),2],
 ['oracle',0x807,hype,1],['bbo',0x80e,hype,2],['precision',0x8f1,hype,4],['perpAsset',0x80a,hype,8],
 ['canonical',0x3335,selector('isLane(address)')+encode(['address'],[address(0x3333)]).slice(2),1],
 ['attested',0x3335,selector('isLane(address)')+encode(['address'],[address(0x3334)]).slice(2),1],
 ['callbackGas',0x3335,selector('callbackBaseGas()'),1]]
const vault='0xC80648b76312C2F0D8867811e0a4488F6CA001F6'
let id=0
function provider(url){
 let stopped
 return async(method,params=[])=>{
  if(stopped)throw Error('HALTED')
  if(!['eth_chainId','eth_blockNumber','eth_getBlockByNumber','eth_call','eth_getCode','web3_clientVersion'].includes(method))throw Error('SCOPE')
  const request={id:++id,jsonrpc:'2.0',method,params}
  let r
  try{r=await fetch(url,{method:'POST',body:JSON.stringify(request),headers:{'content-type':'application/json'},signal:AbortSignal.timeout(8000)})}
  catch{throw Error('TRANSPORT')}
  if(!r.ok){
   if(r.status===429||r.status===503||r.headers.has('retry-after'))stopped=true
   throw Error('HTTP_'+r.status)
  }
  const body=await r.json()
  if(body.id!==request.id)throw Error('ID')
  if(body.error){
   if(/rate limit|too many|quota/i.test(body.error.message)){stopped=true;throw Error('THROTTLED')}
   throw Error('RPC_'+Number(body.error.code))
  }
  if(typeof body.result==='undefined')throw Error('MISSING')
  return body.result
 }
}
function decode(tag,result,words){
 if(result==='0x')return 'EMPTY'
 if(!E.isHexString(result,words*32))return 'MALFORMED'
 if(tag==='perpAsset'){
  try{
   const type=['tuple(string,uint32,uint8,uint8,bool)']
   const [asset]=E.AbiCoder.defaultAbiCoder().decode(type,result)
   return asset[0]==='HYPE'&&asset[2]<=6n&&asset[3]>0n&&encode(type,[asset])===result?'SHAPE_OK':'INVALID_ASSET'
  }catch{return 'MALFORMED'}
 }
 const v=Array.from({length:words},(_,i)=>BigInt(E.dataSlice(result,i*32,i*32+32)))
 if(v.some(x=>x>=(1n<<64n)))return 'RANGE'
 if(tag==='status')return v[0]===0n&&v[1]===0n&&v[3]&&v[4]&&v[6]<=2000n?'LIVE':'NOT_LIVE'
 if(tag==='canonical'||tag==='attested')return v[0]===1n?'LANE':'UNCONFIRMED'
 if(tag==='bbo')return v[0]&&v[1]>=v[0]?'SHAPE_OK':'INVALID_BOOK'
 if(tag==='precision')return v[0]+v[1]===6n&&v[2]&&v[3]?'SHAPE_OK':'INVALID_DEPTH'
 return v.every(x=>x>0n)?'SHAPE_OK':'ZERO'
}
async function main(){
 const sources=[]
 for(const url of rpc){
  const call=provider(url),report={provider:new URL(url).hostname,methods:{}}
  sources.push({url,call,report})
  try{
   if(BigInt(await call('eth_chainId'))!==99901n)throw Error('WRONG_CHAIN')
   report.head=Number(BigInt(await call('eth_blockNumber')))
  }catch(e){report.error=e.name==='SyntaxError'?'INVALID_JSON':e.message}
 }
 const valid=sources.filter(x=>x.report.head>0)
 const common=valid.length?Math.min(...valid.map(x=>x.report.head))-1:0
 const height=E.toQuantity(common)
 for(const {call,report} of valid){
  try{
   report.block=(await call('eth_getBlockByNumber',[height,false])).hash
   const code=await call('eth_getCode',[vault,height])
   if(code==='0x')throw Error('NO_LEGACY')
   report.legacy=E.keccak256(code)
   for(const [key,to,data,words] of checks){
    await wait(350)
    const start=Date.now()
    try{
     const result=await call('eth_call',[{to:address(to),data},['height','status'].includes(key)?height:'latest'])
     report.methods[key]=[decode(key,result,words),Date.now()-start]
    }catch(e){report.methods[key]=[e.name==='SyntaxError'?'INVALID_JSON':e.message,Date.now()-start]}
   }
  }catch(e){report.error=e.name==='SyntaxError'?'INVALID_JSON':e.message}
 }
 for(const {report} of sources)console.log('PRECOMPILE',report.provider,report.error||Object.entries(report.methods).map(([k,v])=>k+'='+v[0]).join(' '))
 const agreed=valid.filter(a=>a.report.legacy&&valid.some(b=>a!==b&&a.report.legacy===b.report.legacy&&a.report.block===b.report.block))
 const result={height:common,sources:sources.map(x=>x.report),fork:false,authorized:false}
 // No account impersonation, state injection or writes on this fork.
 for(const {url,report} of agreed){
  if(report.error||Object.values(report.methods).some(v=>/HTTP|HALTED|THROTTLED/.test(v[0])))continue
  const port=18604+rpc.indexOf(url)
  const child=spawn('anvil',['--host','127.0.0.1','--port',String(port),'--fork-url',url,'--fork-block-number',String(common),'--no-mining','--hardfork','paris','--no-storage-caching'],{stdio:['ignore','ignore','pipe']})
  let failure='START',message=''
  child.stderr.on('data',buf=>{message=(message+buf).slice(-2400)})
  let dead=false;child.on('exit',()=>{dead=true})
  try{
   const local=provider('http://127.0.0.1:'+port)
   for(let i=0;i<15&&!dead;i++){
    await wait(1000)
    try{
     failure='CLIENT'
     if(!/anvil/i.test(await local('web3_clientVersion')))continue
     failure='CHAIN_OR_BLOCK'
     if(BigInt(await local('eth_chainId'))!==99901n||Number(await local('eth_blockNumber'))!==common)break
     failure='BYTECODE'
     if(E.keccak256(await local('eth_getCode',[vault,'latest']))!==report.legacy)break
     failure='MANDATE'
     const mandate=await local('eth_call',[{to:vault,data:selector('hedgeMandate()')},'latest'])
     if(!E.isHexString(mandate,32)||BigInt(mandate)===0n)break
     result.fork=true
     break
    }catch(e){if(e.message!=='TRANSPORT'){failure+='_'+e.name+'_'+e.message.slice(0,32);break}}
   }
  }finally{child.kill()}
  if(!result.fork){
   const category=/gas limit/i.test(message)?'GAS_LIMIT':/hardfork/i.test(message)?'HARD_FORK':/deserializ|invalid type|parse|missing field/i.test(message)?'DECODING':/rate limit|429/i.test(message)?'RATE':/transport|connection/i.test(message)?'TRANSPORT':/error/i.test(message)?'STARTUP':'UNKNOWN'
   console.log('FORK_DIAG',report.provider,failure,category,dead)
  }
  console.log('FORK_READ',report.provider,common,result.fork)
  if(result.fork)break
 }
 fs.writeFileSync(process.argv[2],JSON.stringify(result,null,2))
 if(!result.fork)process.exitCode=1
}
main().catch(e=>{console.error('CHECK_FAILED',e.name);process.exitCode=1})
