// Public reads only. Identities, assets and RPC targets are pinned by release.
import Chain from '../automation/chain.cjs'
import Networks from '../automation/networks.cjs'
import Margin from '../automation/activation21/margin236.cjs'
import Route from '../automation/activation21/route237.cjs'
import Native from '../automation/activation21/el1read236.cjs'
import Gateway from '../automation/activation21/rpc234.cjs'
import Monitor from '../automation/activation21/v5-monitor.cjs'
import Hyper from '../automation/v5/hyper235.cjs'
import {Interface,parseUnits} from '../automation/readonly-ethers.mjs'
const response=(body,status=200)=>new Response(JSON.stringify(body,(_,v)=>typeof v==='bigint'?String(v):v),
 {status,headers:{'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'}})
const hash=x=>/^0x[0-9a-f]{64}$/i.test(x)&&BigInt(x)>0n
async function info(p,type,params={}){
 const q=await fetch(Networks.profiles[p.network].network.infoURL,{method:'POST',headers:{'content-type':'application/json'},
  signal:AbortSignal.timeout(8500),redirect:'manual',credentials:'omit',body:JSON.stringify({type,user:p.roles.account,...params})})
 if(!q.ok)throw Error('INFO_UNAVAILABLE')
 const raw=await q.text()
 if(raw.length>1500000)throw Error('HISTORY_LIMIT')
 return JSON.parse(raw)
}
export function events(rows,fills,user,startTime,endTime){
 const out=[],seen=new Set()
 const ok=row=>hash(row?.hash)&&Number.isSafeInteger(row.time)&&row.time>=startTime&&row.time<=endTime
 if(Array.isArray(rows))for(const row of rows.filter(ok)){
  const d=row.delta||{}
  let kind
  if(d.type==='accountClassTransfer'&&typeof d.toPerp==='boolean')kind=d.toPerp?'Spot → Perps':'Perps → Spot'
  else if(d.type==='deposit')kind='Deposit'
  else if(d.type==='send'&&Route.eq(d.destination,user)&&d.token==='USDC'&&d.destinationDex==='')kind='Perps credit'
  else if(d.type==='internalTransfer'&&Route.eq(d.destination,user))kind='Internal transfer'
  else continue
  const amount=d.usdc??d.amount
  if(typeof amount!=='string'||!/^\d{1,18}(\.\d{1,6})?$/.test(amount))continue
  const key=row.hash+kind
  if(seen.has(key))continue
  seen.add(key)
  out.push({time:row.time,hash:row.hash,kind,amount:String(parseUnits(amount,6)),user})
 }
 if(Array.isArray(fills))for(const f of fills.filter(ok)){
  if(f.coin!=='HYPE'||!['A','B'].includes(f.side)||!Number.isSafeInteger(f.tid)||seen.has(f.tid)||
   typeof f.sz!=='string'||!/^\d{1,18}(\.\d{1,18})?$/.test(f.sz))continue
  seen.add(f.tid)
  out.push({time:f.time,kind:f.side==='A'?'Sell fill':'Buy fill',hash:f.hash,size:f.sz,tid:f.tid,user})
 }
 return out.sort((a,b)=>b.time-a.time)
}
// Supplement the immutable V5 archive with bounded finalized mandate logs. A
// proposal or report is not a confirmed venue fill. Never index an orphan.
const mandateABI=new Interface(['event Mandate(address indexed operator,uint64 expiry,uint128 maxOrder)',
 'event Proposed(bytes32 indexed id,uint256 revision,int256 size)',
 'event Report(bytes32 indexed id,bytes32 indexed evidence,int256 fill,int256 remaining,bool closed)',
 'event PositionReconciled(address indexed user,bytes32 indexed market,uint256 indexed next,int256 previous,int128 size,uint128 freeMargin,uint64 start,uint64 end,bytes32 sourceA,bytes32 sourceB)'])
export async function mandateLog(p,request=fetch){
 const net=Networks.profiles[p.network]?.network
 if(!net||net.chain!==p.chain||p.rpc!==net.rpcURL)throw Error('SCOPE')
 // Restart an entire read on failover. Never retry a wrong chain, reorg or scope failure.
 const endpoint=p.chain===99901?'https://elysium-rpc.publicnode.com':net.rpcURL
 try{return await windowRead(p,request,endpoint)}
 catch(e){
  if(endpoint===net.rpcURL||e.message!=='RPC')throw e
  return windowRead(p,request,net.rpcURL)
 }
}
async function windowRead(p,request,endpoint){
 const signal=AbortSignal.timeout(5900)
 let id=0
 const call=async(method,params)=>{
  const q={jsonrpc:'2.0',method,params,id:++id}
  let x
  try{
   const r=await request(endpoint,{method:'POST',body:JSON.stringify(q),signal,redirect:'manual',credentials:'omit',headers:{'Content-Type':'application/json'}})
   if(!r.ok||r.redirected)throw Error('RPC')
   x=await r.json()
  }catch{throw Error('RPC')}
  if(x?.id!==q.id||x?.jsonrpc!=='2.0')throw Error('BATCH')
  if(x.error||!Object.hasOwn(x,'result'))throw Error('RPC')
  return x.result
 }
 const block=tag=>call('eth_getBlockByNumber',[tag,false])
 const [c,b]=await Promise.all([call('eth_chainId',[]),block('finalized')])
 if(+c!==p.chain||!hash(b.hash)||!(+b.number>0))throw Error('FINALITY')
 const from=Math.max(0,+b.number-999)
 const topics=['Mandate','Proposed','Report','PositionReconciled'].map(x=>mandateABI.getEvent(x).topicHash)
 const logs=await call('eth_getLogs',[{address:p.mandate,fromBlock:'0x'+from.toString(16),toBlock:b.number,topics:[topics]}])
 if(logs.length>15||!Array.isArray(logs))throw Error('HISTORY_LIMIT')
 const seen=new Set(),events=[]
 for(const l of logs){
  const key=l.transactionHash+'/'+l.logIndex
  if(!Route.eq(l.address,p.mandate)||l.removed||!hash(l.transactionHash)||!hash(l.blockHash)||
   !(+l.blockNumber>=from&&+l.blockNumber<=+b.number)||seen.has(key))throw Error('LOG')
  seen.add(key)
  const a=await block(l.blockNumber)
  if(a.hash!==l.blockHash||a.transactions[+l.transactionIndex]!==l.transactionHash)throw Error('REORG')
  const e=mandateABI.parseLog(l)
  if(!e||e.name==='PositionReconciled'&&e.args.user!==p.roles.account)throw Error('SCOPE')
  events.push({height:+a.number,time:+a.timestamp*1000,hash:l.transactionHash,kind:e.name,
   operator:e.name==='Mandate'?e.args.operator:undefined,sequence:e.name==='PositionReconciled'?String(e.args.next):undefined})
 }
 if((await block(b.number)).hash!==b.hash)throw Error('REORG')
 return {from,to:+b.number,hash:b.hash,provider:endpoint===p.rpc?'Kinetiq':'PublicNode',events}
}
export async function margin(req,pack){
 const u=new URL(req.url),key=u.searchParams.get('network')
 if(req.method!=='GET'||!['mainnet','testnet'].includes(key)||[...u.searchParams].length!==1)return response({error:'INVALID_NETWORK'},400)
 const r=Route.scope(key),p=pack.plans[key]
 if(p.planHash!==r.plan||p.roles.account!==r.user||p.chain!==r.chain||p.source.chain!==r.source)return response({error:'RELEASE_SCOPE'},409)
 const scope={account:r.user,plan:r.plan,chain:r.chain,hyper:r.source}
 try{
  if(u.pathname==='/api/v5/mandate-log')return response({...scope,...await mandateLog(p)})
  if(u.pathname==='/api/v5/native'){
   const data=await Gateway.gateway(key)((send)=>Native.observe(p,Monitor.reader(key,send),Date.now,true))
   return response({...scope,native:data})
  }
  if(u.pathname==='/api/v5/funding'){
   const endTime=Date.now(),startTime=endTime-86400000
   const [rows,fills]=await Promise.all(['userNonFundingLedgerUpdates','userFillsByTime'].map(type=>info(p,type,{startTime,endTime}).catch(()=>null)))
   return response({...scope,startTime,endTime,ledgerAvailable:Array.isArray(rows),fillsAvailable:Array.isArray(fills),
    events:events(rows,fills,r.user,startTime,endTime)})
  }
  const call=Chain.clients(AbortSignal.timeout(10500),undefined,key).l1
  const [d,l,agents,exists]=await Promise.all([Margin.read(p),Hyper.snapshot(call,p).catch(()=>null),
   info(p,'extraAgents').catch(()=>null),call('eth_call',[Route.userCall(r),'latest']).catch(()=>null)])
  const registered=/^0x0{63}[01]$/.test(exists)?BigInt(exists)===1n:null
  const verified=!!l&&Date.now()-l.time<15000&&Date.now()-d.at<15000&&l.account===r.user&&
   BigInt(d.perp)===l.position&&l.free===(BigInt(d.free)>0n?BigInt(d.free):0n)
  const role=registered===d.registered?registered:null
  const operatorAgent=Array.isArray(agents)?agents.some(a=>Route.eq(a.address,r.operator)&&Number(a.validUntil)>Date.now()):null
  return response({...scope,...d,registered:role,infoRole:d.registered,userExists:registered,operatorAgent,
   source:'Hyperliquid Info + HyperEVM L1Read',verified,l1At:l?.time,anchor:l?.hash,mark:l?.mark,oracle:l?.oracle,
   issue:!l?'L1_UNAVAILABLE':!verified?'ACCOUNT_DISAGREEMENT':role===null?'REGISTRATION_UNVERIFIED':!role?'ACCOUNT_NOT_REGISTERED':null})
 }catch{return response({...scope,error:'SOURCE_UNAVAILABLE'},503)}
}
