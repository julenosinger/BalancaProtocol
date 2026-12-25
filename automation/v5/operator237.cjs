'use strict'
// Isolated operator entrypoints only. No wallet or secret in the Preview.
const F=require('./finality.cjs'),{check,hash}=F
const {profiles}=require('../networks.cjs')
const {verifyTypedData,ZeroAddress}=require('./typed-ethers23.mjs')
const {keccak256,concat,toBeHex,toUtf8Bytes}=require('./hash23.mjs')
const {parseUnits}=require('../readonly-ethers.mjs')
const {minimum}=require('../activation21/margin236.cjs')
const {validate}=require('./permit234a.cjs')
const {order}=require('./operator232.cjs')
const domain={name:'Exchange',version:'1',chainId:1337,verifyingContract:ZeroAddress}
const types={Agent:[{name:'source',type:'string'},{name:'connectionId',type:'bytes32'}]}
function scope(p,chain,user){
 const spec=profiles[p.network]
 check(spec.network.chain===p.chain&&chain===spec.hyper.chain&&chain===p.source.chain&&user===p.roles.account&&
  p.source.asset===spec.index&&hash(p.planHash),'WRONG_OPERATOR_SCOPE')
 return spec
}
// Exact ordered one-IOC subset of Hyperliquid SDK msgpack. No generic signing path.
function encoded(p,a,id){
 const o=a?.orders?.[0]
 check(hash(id)&&a.type==='order'&&a.grouping==='na'&&o?.a===p.source.asset&&o.a<256&&o.a>=128&&
  typeof o.p==='string'&&typeof o.s==='string'&&typeof o.b==='boolean'&&typeof o.r==='boolean'&&
  [o.p,o.s].every(n=>/^(?:0|[1-9]\d{0,14})(?:\.\d{0,17}[1-9])?$/.test(n))&&o.c===id.slice(0,34),'IOC_SCOPE')
 const normalized={type:'order',orders:[{a:o.a,b:o.b,p:o.p,s:o.s,r:o.r,t:{limit:{tif:'Ioc'}},c:o.c}],grouping:'na'}
 check(JSON.stringify(normalized)===JSON.stringify(a),'IOC_PAYLOAD')
 const size=parseUnits(o.s,18),price=parseUnits(o.p,18)
 check(size>0n&&size%10n**16n===0n&&size<=BigInt(p.limits.maxPosition)&&size<=BigInt(p.limits.dailyLimit)&&
   size*price>=minimum*10n**30n,'IOC_FINANCIAL_LIMIT')
 const str=x=>{const b=toUtf8Bytes(x);return concat([Uint8Array.from(b.length<32?[160+b.length]:[217,b.length]),b])}
 const flag=b=>b?'0xc3':'0xc2'
 // Each tag is a MessagePack map, array or uint8 marker.
 return concat(['0x83',str('type'),str('order'),str('orders'),'0x9187',str('a'),Uint8Array.of(204,o.a),
  str('b'),flag(o.b),str('p'),str(o.p),str('s'),str(o.s),str('r'),flag(o.r),
  str('t'),'0x81',str('limit'),'0x81',str('tif'),str('Ioc'),str('c'),str(o.c),str('grouping'),str('na')])
}
function message(p,a,id,nonce,expires){
 check(Number.isSafeInteger(nonce)&&nonce>0&&Number.isSafeInteger(expires)&&expires>nonce&&expires-nonce<=300000,'EXPIRED_IOC')
 const connectionId=keccak256(concat([encoded(p,a,id),toBeHex(nonce,8),'0x0000',toBeHex(expires,8)]))
 return {source:p.network==='mainnet'?'a':'b',connectionId}
}
async function pair(p,chain,tx,key,request=fetch){
 const n=profiles[p.network]
 check(p.chain===chain&&chain===n.network.chain&&hash(tx)&&typeof key==='string'&&/^[\w-]+$/.test(key),'FINALITY_SCOPE')
 const signal=AbortSignal.timeout(12500)
 return Promise.all([['Kinetiq',n.network.rpcURL],['Alchemy',n.alchemy+'/v2/'+key]].map(async ([provider,url])=>{
  const view=await F.readView({tx},async jobs=>{
   const r=await request(url,{method:'POST',signal,redirect:'manual',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(jobs.map(([method,params],id)=>({jsonrpc:'2.0',method,params,id})))})
   check(r.ok&&!r.redirected,'FINALITY_RPC')
   const data=await r.json()
   check(Array.isArray(data)&&data.length===jobs.length,'FINALITY_BATCH')
   return jobs.map((_,i)=>{
    const row=data.find(x=>x.id===i)
    check(row?.jsonrpc==='2.0'&&!row.error&&Object.hasOwn(row,'result'),'FINALITY_ROW')
    return row.result
   })
  })
  check(+view.chainId===chain,'WRONG_CHAIN')
  return {...view,provider}
 }))
}
function transport(p,{db,control,agent,readState,observe,dailyWrites=0,request=fetch,clock=Date.now}){
 const n=scope(p,p.source.chain,p.roles.account)
 const user=p.roles.account
 async function enabled(chain,account,expires=clock()){
  scope(p,chain,account)
  check(agent.address!==ZeroAddress&&!Object.values(p.roles).includes(agent.address),'REUSED_IDENTITY')
  const r=await request(n.network.infoURL,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(4500),
   headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'extraAgents',user})})
  check(r.ok&&!r.redirected,'AGENT_UNAVAILABLE')
  const rows=await r.json()
  check(Array.isArray(rows)&&rows.some(x=>x.address?.toLowerCase()===agent.address.toLowerCase()&&
   Number.isSafeInteger(x.validUntil)&&x.validUntil>expires),'AGENT_NOT_BOUND')
  return true
 }
 const terms=async()=>{
  check(Number.isSafeInteger(dailyWrites)&&dailyWrites>0,'DAILY_LIMIT')
  const g=await control.get()
  check(g.role==='operator','WRONG_ROLE')
  const v=validate(p,g,await control.policy(g.grant_id),clock())
  check(v.purpose==='HEDGE_IOC'&&v.trader===p.roles.operator,'HEDGE_ONLY')
  return v
 }
 return {ready:async(chain,account)=>enabled(chain,account,(await terms()).end),
  async submitIOC({chain,account,id,action,expires}){
   const v=await terms()
   check(v.end===expires,'IOC_EXPIRY')
   const key=[p.chain,p.mandate,v.trader,v.nonce].join('/')
   const [s,{t}]=await Promise.all([readState(v.trader),observe(),enabled(chain,account,expires)])
   const expected=order(p,v,s,t,clock(),id)
   check(id===expected.id&&JSON.stringify(expected.action)===JSON.stringify(action),'ACTION_CHANGED')
   const nonce=clock(),a=message(p,action,id,nonce,expires)
   const reserved=await db.prepare("INSERT OR IGNORE INTO v5_ioc237(plan,intent,agent,nonce,digest) "+
    "SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM v5_execution WHERE scope=? AND intent=? AND phase='IOC_UNCERTAIN') "+
    "AND (SELECT COUNT(*) FROM v5_ioc237 WHERE plan=? AND nonce>=?) < ?")
    .bind(p.planHash,id,agent.address,nonce,a.connectionId,key,id,p.planHash,Math.floor(nonce/86400000)*86400000,dailyWrites).run()
   check(reserved.meta.changes===1,'DUPLICATE_OR_UNCONFIRMED')
   check(JSON.stringify(await terms())===JSON.stringify(v),'GRANT_CHANGED')
   const signed=await agent.signTypedData(domain,types,a)
   check(verifyTypedData(domain,types,a,signed)===agent.address,'AGENT_SIGNATURE')
   const signature={r:signed.slice(0,66),s:'0x'+signed.slice(66,130),v:parseInt(signed.slice(130),16)}
   check([27,28].includes(signature.v)&&JSON.stringify(await terms())===JSON.stringify(v),'STOP_OR_CHANGED')
   order(p,v,s,t,clock(),id)
   const res=await request(new URL('/exchange',n.network.infoURL).href,{method:'POST',signal:AbortSignal.timeout(5500),
    headers:{'Content-Type':'application/json'},redirect:'manual',body:JSON.stringify({action,nonce,expiresAfter:expires,signature})})
   check(res.ok&&!res.redirected&&(await res.json()).status==='ok','RECOVER_BY_CLOID')
   return {state:'AWAITING_FILLS',cloid:id.slice(0,34)}
  }}
}
module.exports={pair,encoded,message,transport,scope}
