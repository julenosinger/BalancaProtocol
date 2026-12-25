'use strict'
const {Interface}=require('../readonly-ethers.mjs')
const {check}=require('../config.cjs')
const {profiles}=require('../networks.cjs')
const abi=new Interface([
 'event Capital(address indexed token,uint256 indexed revision,tuple(uint128 reserves,uint128 committed,uint128 hedge,uint128 fees) balances)',
 'event Swap(bytes32 indexed id,address indexed trader,bool buy,uint128 size,tuple(uint128 input,uint128 output,uint128 fee,uint128 price,int256 exposure,uint256 version) quote)',
 'event Checkpoint(bytes32 indexed scope,uint256 sequence,bytes32 info,bytes32 read)',
 'event AtomicTrade(bytes32 indexed scope,bytes32 indexed id,bytes32 prices)',
 'event PositionReconciled(address indexed user,bytes32 indexed market,uint256 indexed next,int256 previous,int128 size,uint128 freeMargin,uint64 start,uint64 end,bytes32 sourceA,bytes32 sourceB)',
 'event Paused(address account)','event Unpaused(address account)',
 'function deposit(address,uint128)','function withdraw(address,uint128,bool)'
])
const text=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v)
const tag=n=>'0x'+n.toString(16)
const id=x=>/^0x[a-f\d]{64}$/i.test(x)
function decode(p,l,b,r,t){
 check(id(l.transactionHash)&&!l.removed&&l.blockHash===b.hash&&l.blockNumber===b.number&&r.blockHash===b.hash&&
  r.transactionHash===l.transactionHash&&r.status==='0x1'&&t.hash===l.transactionHash&&t.blockHash===b.hash&&
  r.logs.some(x=>x.logIndex===l.logIndex&&x.address===l.address&&x.data===l.data&&text(x.topics)===text(l.topics)),'INVALID_EVENT')
 const e=abi.parseLog(l)
 if(!e)return
 const emitter=e.name==='PositionReconciled'?p.mandate:p.amm
 if(l.address.toLowerCase()!==emitter.toLowerCase())return
 const fields=e.args.toObject(true)
 if(e.name==='Capital'){
  check(p.tokens.includes(fields.token),'WRONG_TOKEN')
  const method=abi.parseTransaction({data:t.input})
  if(method&&['withdraw','deposit'].includes(method.name)&&t.to?.toLowerCase()===p.amm.toLowerCase()){
   check(method.args[0]===fields.token,'WRONG_TOKEN')
   fields.flow=method.name
   fields.amount=method.args[1]
  }
 }
 return [p.chain,p.planHash,+b.number,b.hash,l.transactionHash,+l.logIndex,e.name,
  text({utc:new Date(+b.timestamp*1000).toISOString(),fields:{...fields,emitter}})]
}
function transport(p,request=fetch,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),clock=Date.now){
 const c=profiles[p.network].network
 check(c.chain===p.chain,'WRONG_CHAIN')
 const url=p.chain===99901?'https://elysium-rpc.publicnode.com':c.rpcURL
 // This queue belongs to one read-only index pass. Give Testnet a quiet
 // interval after header sampling, including when the last read was throttled.
 let id=0,tail=Promise.resolve(),retries=0
 const start=clock(),gap=p.chain===99801?1050:0
 let next=start+gap
 async function send(method,params){
  while(true){
   const delay=Math.max(0,next-clock())
   check(clock()+delay<start+42000&&delay<=6500,'INDEX_BUDGET')
   if(delay)await wait(delay)
   const n=++id
   next=clock()+gap
   let r
   try{
    r=await request(url,{method:'POST',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(6500),
     headers:{'Content-Type':'application/json'},body:text({method,params,id:n,jsonrpc:'2.0'})})
   }catch(e){
    if(!['TypeError','TimeoutError'].includes(e.name)||retries>=2)throw Error('RPC_UNAVAILABLE')
    next=clock()+1250*2**retries++
    continue
   }
   check(!r.redirected,'RPC_UNAVAILABLE')
   if([429,502,503,504].includes(r.status)&&retries<2){
    const value=r.headers.get('retry-after')
    const timeout=value==null?0:/^[0-9]+$/.test(value)?1000*Number(value):Date.parse(value)-clock()
    check(Number.isFinite(timeout),'INDEX_BUDGET')
    next=clock()+Math.max(1250*2**retries++,timeout)
    continue
   }
   check(r.ok,'RPC_UNAVAILABLE')
   const raw=await r.text()
   check(raw.length<1600000,'RANGE_TOO_LARGE')
   const x=JSON.parse(raw)
   check(x.id===n,'RPC_UNAVAILABLE')
   if(x.error?.code===-32017&&x.result==null&&retries<2){
    next=clock()+1250*2**retries++
    continue
   }
   check(x.result!=null&&!x.error,'RPC_UNAVAILABLE')
   return x.result
  }
 }
 return async(method,params)=>{
  check(['eth_getLogs','eth_chainId','eth_getBlockByNumber','eth_getTransactionReceipt','eth_getTransactionByHash'].includes(method),'READ_ONLY')
  // Preserve the rejection so a failed pass cannot continue advancing its cursor.
  const task=tail.then(()=>send(method,params))
  tail=task.then(()=>undefined)
  tail.catch(()=>{})
  return task
 }
}
async function collect(p,call,from,end){
 const blocks=new Map(),txs=new Map()
 const list=await call('eth_getLogs',[{address:[p.amm,p.mandate],fromBlock:tag(from),toBlock:tag(end)}])
 check(Array.isArray(list)&&list.length<=400,'RANGE_TOO_LARGE')
 const events=[]
 for(const l of list){
  if(!abi.getEvent(l.topics?.[0]))continue
  check(+l.blockNumber>=from&&+l.blockNumber<=end,'BAD_HEADER')
  if(!txs.has(l.transactionHash)){
   check(txs.size<7,'RANGE_TOO_LARGE')
   const row=await Promise.all(['eth_getBlockByNumber','eth_getTransactionReceipt','eth_getTransactionByHash'].map((m,i)=>
    call(m,i?[l.transactionHash]:[l.blockNumber,false])))
   blocks.set(l.blockNumber,row[0])
   txs.set(l.transactionHash,row)
  }
  const v=decode(p,l,...txs.get(l.transactionHash))
  if(v)events.push(v)
 }
 const anchor=await call('eth_getBlockByNumber',[tag(end),false])
 check(id(anchor.hash)&&+anchor.number===end,'BAD_HEADER')
 return {events,height:end,hash:anchor.hash}
}
async function index(db,p,ledger,call=transport(p)){
 check(ledger?.verifiedDeployment&&ledger.planHash===p.planHash&&ledger.chain===p.chain,'WRONG_CHAIN')
 const prev=await db.prepare('SELECT * FROM v5_cursor236 WHERE chain=? AND plan=?').bind(p.chain,p.planHash).first()
 const [chain,fin]=await Promise.all([call('eth_chainId',[]),call('eth_getBlockByNumber',['finalized',false])])
 check(+chain===p.chain&&id(fin.hash),'FINALITY_UNAVAILABLE')
 const end=Math.min(+fin.number,+ledger.finalized.number)
 if(prev){
  if(end<=prev.height)return 0
  const b=await call('eth_getBlockByNumber',[tag(prev.height),false])
  check(b.hash===prev.hash,'CURSOR_REORG')
 }
 const first=prev?prev.height+1:Math.max(0,end-3999)
 let last=Math.min(first+3999,end),r
 while(!r){
  try{r=await collect(p,call,first,last)}
  catch(e){if(e.message!=='RANGE_TOO_LARGE'||last===first)throw e;last=Math.floor((first+last)/2)}
 }
 const b=await call('eth_getBlockByNumber',[fin.number,false])
 check(b.hash===fin.hash,'FINALITY_CHANGED')
 await db.batch([...r.events.map(row=>db.prepare('INSERT OR IGNORE INTO v5_events236 VALUES (?,?,?,?,?,?,?,?)').bind(...row)),
  db.prepare('INSERT INTO v5_cursor236 VALUES (?,?,?,?) ON CONFLICT(chain,plan) DO UPDATE SET height=excluded.height,hash=excluded.hash WHERE v5_cursor236.height<excluded.height').bind(p.chain,p.planHash,r.height,r.hash)])
 return r.events.length
}
module.exports={decode,transport,collect,index}
