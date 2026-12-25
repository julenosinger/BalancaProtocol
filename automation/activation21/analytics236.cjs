'use strict'
// Finalized Elysium block + contemporaneous external observations. Display only.
// Neither contract authorization nor swap quotes consume this archive.
const {verify}=require('./finality236.cjs')
const ok=/^0x[a-f0-9]{64}$/i, uint=x=>typeof x==='string'&&/^\d{1,78}$/.test(x)
const fresh=(a,b)=>Number.isSafeInteger(a)&&Math.abs(a-b)<=15000
const plain=x=>JSON.parse(JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v))
function point(doc,p,cp){
 try{
  const {ledger:l,market:m}=doc,v=l.vault,b=l.head,stamp=+b.timestamp*1000
  if(doc.chain!==p.chain||doc.key!==p.network||l.chain!==p.chain||l.planHash!==p.planHash||
   l.version!==5||!l.verifiedDeployment||v.account!==p.roles.account||!ok.test(b.hash)||
   cp.hash!==b.hash||!(cp.final_height>=+b.number)||!ok.test(cp.final_hash)||
   +l.arbSys.id!==p.chain||+l.arbSys.height!==+b.number||!fresh(doc.started,stamp))return
  const [base,quote]=v.rows
  if(![base,quote].every(r=>[r.reserves,r.available,r.fees].every(uint)&&BigInt(r.available)<=BigInt(r.reserves)))return
  const body={unit:'1000000000000000000',amm:p.amm,chain:p.chain,plan:p.planHash,height:+b.number,hash:b.hash,
   revision:v.revision,sequence:v.sequence,base:{...base,token:p.tokens[0]},quote:{...quote,token:p.tokens[1]},
   finalHeight:cp.final_height,finalHash:cp.final_hash,account:p.roles.account}
  if(doc.native?.chain===p.chain&&doc.native.state==='PINNED'&&doc.native.account===p.roles.account&&
    fresh(Number(doc.native.ms),stamp))body.native=doc.native
  const d=m?.dedicated,x=m?.prices
  if(m?.chain===p.chain&&m.key===p.network&&d&&fresh(d.at,stamp)&&uint(d.free)&&/^-?\d+$/.test(d.position)){
   const stock=BigInt(v.inventory),pos=BigInt(d.position)
   Object.assign(body,{position:d.position,free:d.free,inventory:v.inventory,observedAt:d.at,net:stock+pos,
    ratioBps:stock>0n?(pos<0n?-pos*10000n/stock:0n):null,accounting:doc.management?.accounting??null})
   if(d.complete&&d.fills24h===0)body.noHypeFills24h=true
  }
  if(m?.chain===p.chain&&m.key===p.network&&x?.asset==='HYPE'&&x.index===p.source.asset&&x.hyperChain===p.source.chain&&
   ok.test(x.hash)&&fresh(x.time,stamp)&&fresh(x.infoAt,stamp)&&x.agree===true&&
   [x.mark,x.oracle,x.externalMark,x.externalOracle].every(n=>uint(n)&&BigInt(n)>0n)){
   body.prices=x
   body.indicative={source:'Hyperliquid Info',crossCheck:'HyperEVM L1Read',received:x.infoAt,started:x.time,mark18:x.mark,
    value:BigInt(base.reserves)*BigInt(x.mark)/10n**30n+BigInt(quote.reserves),tradeSpreadOK:x.validSpread===true}
  }
  return {stamp,height:+b.number,hash:b.hash,body:JSON.stringify(plain(body))}
 }catch{return}
}
async function checkpoint(db,p,ledger,call,slot){
 if(!ledger?.verifiedDeployment||ledger.planHash!==p.planHash||ledger.chain!==p.chain)return
 const results=await db.prepare(`SELECT a.slot,json_extract(body,'$.ledger.head.number') n,
 json_extract(body,'$.ledger.head.timestamp') t,json_extract(body,'$.ledger.head.hash') h
 FROM activation_samples a LEFT JOIN v5_final236 f ON f.chain=a.chain AND f.slot=a.slot
 WHERE a.chain=? AND a.slot>=? AND f.slot IS NULL AND json_extract(body,'$.ledger.planHash')=?
 ORDER BY a.slot DESC LIMIT 48`).bind(p.chain,slot-290,p.planHash).all()
 const candidates=results.results.filter(x=>+x.n<=+ledger.finalized.number).slice(0,4)
 if(!candidates.length)return 0
 const rows=await verify(candidates,p.chain,call)
 const commands=rows.map(r=>db.prepare('INSERT OR IGNORE INTO v5_final236 VALUES (?,?,?,?,?)').bind(...r))
 await db.batch([...commands,db.prepare('DELETE FROM v5_final236 WHERE chain=? AND slot<?').bind(p.chain,slot-2016),
  db.prepare('DELETE FROM v5_proof_metrics236 WHERE chain=? AND stamp<?').bind(p.chain,(slot-2016)*300000)])
 return rows.length
}
async function history(db,p,now=Date.now()){
 const min=Math.floor(now/300000)-289
 const rows=await db.prepare(`SELECT a.body,f.hash,f.final_height,f.final_hash FROM activation_samples a
 JOIN v5_final236 f ON f.chain=a.chain AND f.slot=a.slot
 WHERE a.chain=? AND a.slot>=? ORDER BY a.slot DESC LIMIT 290`).bind(p.chain,min).all()
 const seen=new Set(),history=[]
 for(const row of rows.results){
  try{
   const d=JSON.parse(row.body),r=point(d,p,row)
   if(!r||seen.has(r.height)||r.stamp<now-86400000||r.stamp>now)continue
   seen.add(r.height)
   history.push(r)
  }catch{}
 }
 const events=await db.prepare('SELECT height,hash,tx,idx,kind,body FROM v5_events236 WHERE chain=? AND plan=? ORDER BY height DESC,idx DESC LIMIT 120')
  .bind(p.chain,p.planHash).all()
 return {events:events.results,network:p.network,chain:p.chain,planHash:p.planHash,amm:p.amm,writes:0,maySign:false,asOf:now,
  history:history.sort((a,b)=>b.height-a.height)}
}
function metric(db,chain,start,result){
 const reason=result?.error||result?.reason
 const code=reason&&/^[A-Z_]{2,64}$/.test(reason)?reason:'DENIED'
 const success=!!(result?.signatures?.length||result?.order&&result?.expires&&!reason)
 return db.prepare('INSERT INTO v5_proof_metrics236 VALUES (?,?,?,?,?)')
  .bind(chain,start,+success,Date.now()-start,success?'PRODUCED':code).run()
}
module.exports={point,history,checkpoint,metric}
