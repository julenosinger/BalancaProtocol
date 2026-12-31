'use strict'
// Separate reference series for sparse markets. The extrema bound only
// the prices sampled here, never unobserved trades. A missing side or a
// large basis remains an explicit veto, even with six valid index samples.
const {decimal}=require('../lab/role-oracle.cjs')
const {AbiCoder,keccak256,id}=require('../../vault/node_modules/ethers')
const abi=AbiCoder.defaultAbiCoder(),min=(a,b)=>a<b?a:b,max=(a,b)=>a>b?a:b
const addr='0xca11bde05977b3631167028862be2a173976ca11'
const roles=['witness','reporter','verifier','reconciler']
function check(x,k='INDEX_INVALID'){if(!x)throw Error(k)}
function decode(types,x){
 const values=abi.decode(types,x)
 check(abi.encode(types,values)===x.toLowerCase())
 return values
}
const gap=(a,b)=>(max(a,b)-min(a,b))*100n>b
function observe(raw,role,account,end,now){
 check(roles.includes(role)&&Number.isSafeInteger(end)&&end%60000===0&&Number.isSafeInteger(now)&&now<end&&now>=end-15000)
 const table=new Map()
 for(const [body,reply,at] of raw){
  check(Number.isSafeInteger(at)&&at<=now&&at>=end-15000)
  const calls=[].concat(body),values=Array.isArray(body)?reply:[reply]
  check(calls.length===values.length)
  for(const q of calls){
   const key=q.type||q.method
   check(!table.has(key))
   if(q.type){
    if(['clearinghouseState','openOrders'].includes(key))check(q.user===account)
    table.set(key,{q,v:reply})
   }else{
    const entries=values.filter(x=>x.id===q.id)
    check(entries.length===1&&entries[0].jsonrpc==='2.0'&&!entries[0].error)
    table.set(key,{q,v:entries[0].result})
   }
  }
 }
 check(table.size===8&&BigInt(table.get('eth_chainId').v)===998n)
 const {q:call,v:result}=table.get('eth_call'),{q:code,v:bytes}=table.get('eth_getCode')
 const {q:header,v:b}=table.get('eth_getBlockByNumber')
 check(code.params[0].toLowerCase()===addr&&code.params[1]===b.number&&header.params[0]===b.number&&
  keccak256(bytes)==='0xd5c15df687b16f2ff992fc8d767b4216323184a2bbc6ee2f9c398c318e770891')
 const data=call.params[0].data
 check(call.params[0].to.toLowerCase()===addr&&call.params[1]==='latest'&&data.slice(0,10)===id('aggregate((address,bytes)[])').slice(0,10))
 const [args]=decode(['tuple(address,bytes)[]'],'0x'+data.slice(10))
 const [n,r]=decode(['uint256','bytes[]'],result)
 check(n>1n&&n===BigInt(b.number)+1n&&r.length===8&&args.length===8&&BigInt(r[1])===998n&&r[2]===b.hash&&BigInt(b.hash)>0n)
 for(const [i,k] of ['getCurrentBlockTimestamp','getChainId','getLastBlockHash'].entries())
  check(args[i][0].toLowerCase()===addr&&args[i][1]===id(k+'()').slice(0,10)&&/^0x[a-f0-9]{64}$/i.test(r[i]))
 for(const [i,k] of [0x80a,0x800,0x80f,0x806,0x807].entries())check(BigInt(args[i+3][0])===BigInt(k))
 for(const i of [3,6,7])check(decode(['uint32'],args[i][1])[0]===135n)
 const [owner,index]=decode(['address','uint16'],args[4][1]),[dex,user]=decode(['uint32','address'],args[5][1])
 check(owner===account&&index===135n&&dex===0n&&user===owner)
 const [asset]=decode(['tuple(string,uint32,uint8,uint8,bool)'],r[3])
 const [{universe},ctx]=table.get('metaAndAssetCtxs').v,z=ctx[135]
 check(universe.length===ctx.length&&universe.filter(x=>x.name==='HYPE').length===1&&universe[135].name==='HYPE'&&
  !universe[135].isDelisted&&universe[135].szDecimals===2&&asset[0]==='HYPE'&&asset[2]===2n)
 decimal(z.funding)
 const mark=decimal(z.markPx),oracle=decimal(z.oraclePx),[a,o]=[6,7].map(i=>decode(['uint64'],r[i])[0]*10n**14n)
 const prices=[mark,oracle,a,o]
 check(prices.every(v=>v>0n&&v%1000000000000n===0n)&&!gap(mark,a)&&!gap(oracle,o),'INDEX_DISAGREEMENT')
 const book=table.get('l2Book').v,s=table.get('clearinghouseState').v,orders=table.get('openOrders').v
 const source=Number(BigInt(b.timestamp))*1000
 check(BigInt(b.timestamp)<=BigInt(r[0])&&BigInt(r[0])*1000n<=BigInt(now)&&
   [book.time,s.time,source].every(t=>Number.isSafeInteger(t)&&t<=now&&t>=end-15000),'INDEX_STALE')
 const [lots]=decode(['int64','uint64','int64','uint32','bool'],r[4]),[equity,used]=decode(['int64','uint64','uint64','int64'],r[5])
 const free=decimal(s.marginSummary.accountValue)-decimal(s.marginSummary.totalMarginUsed)
 const positions=s.assetPositions.filter(x=>x.position.coin==='HYPE')
 check(positions.length<=1&&lots*10n**16n===decimal(positions[0]?.position.szi??'0')&&
  max(free,0n)/10n**12n===max(equity-used,0n)&&Array.isArray(orders)&&orders.length===0,'INDEX_ACCOUNT')
 check(table.get('l2Book').q.coin==='HYPE'&&book.coin==='HYPE'&&book.levels.length===2)
 for(const [i,side] of book.levels.entries())check(Array.isArray(side)&&side.length<=20&&side.every((x,j)=>
  decimal(x.px)>0n&&decimal(x.sz)>0n&&(!j||(decimal(x.px)-decimal(side[j-1].px))*(i?1n:-1n)>0n)))
 const empty=book.levels.some(s=>!s.length)
 if(!empty)check(decimal(book.levels[0][0].px)<decimal(book.levels[1][0].px))
 return {role,account,end,source,time:s.time,height:n-1n,hash:b.hash,lots,lo:prices.reduce(min),hi:prices.reduce(max),
  basis:gap(mark,oracle)||gap(a,o),empty}
}
function summarize(windows,now){
 check(windows.length===6&&Number.isSafeInteger(now),'INDEX_COUNT')
 let prev,total=0n,basis=0,empty=0
 for(const [i,rows] of windows.entries()){
  check(rows.length===4&&roles.every(role=>rows.filter(x=>x.role===role).length===1),'INDEX_ROLES')
  const end=(Math.floor(now/60000)+i-5)*60000
  const p=Object.fromEntries(rows.map(x=>[x.role,x])),w=p.witness,r=p.reconciler
  check(r.source>Math.floor(w.time/1000)*1000&&r.height>w.height,'INDEX_ORDER')
  for(const v of rows){
   check(v.end===end&&v.account===w.account&&v.lots===w.lots&&v.lo>0n&&v.hi>=v.lo&&
    [v.source,v.time].every(t=>Number.isSafeInteger(t)&&t<end&&t>=end-15000),'INDEX_WINDOW')
   if(prev){
    const last=prev.p[v.role]
    check(last.account===v.account&&last.height<v.height&&last.hash!==v.hash&&last.source<v.source,'INDEX_REPLAY')
   }
  }
  const lo=rows.map(v=>v.lo).reduce(min),hi=rows.map(v=>v.hi).reduce(max)
  if(rows.some(v=>v.empty))empty++
  if(rows.some(v=>v.basis)||gap(hi,lo))basis++
  if(prev){
   const move=(x,y)=>(max(x-y,y-x)*10000n+y-1n)/y
   total+=max(move(hi,prev.lo),move(lo,prev.hi))**2n
  }
  prev={lo,hi,p}
 }
 let l=0n,h=1n
 while(5n*h*h<total)h*=2n
 while(l<h){const m=(h+l)>>1n;if(5n*m*m>=total)h=m;else l=m+1n}
 return Object.freeze({metric:'OBSERVED_INDEX_ENVELOPE',upperBps:String(l),basis,empty,
  executable:false,certified:0,candleCredit:0})
}
module.exports={observe,summarize}
