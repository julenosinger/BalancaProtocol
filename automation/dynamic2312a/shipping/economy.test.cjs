'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {project,conservation}=require('./economy-ledger.cjs')
const {audited}=require('./economy-panel.cjs')
const {economy}=require('./economy.cjs')
const W=10n**18n,S=W/1000n
const s={key:'unit',x:40n*S,y:2680000n,supply:40n*S,shares:40n*S,fee:10n,capital:7n,rev:8n,nonce:4n,
 a:10n*W,b:10000000n,paused:false}
function swap(buy){
 const order={buy,size:S,nonce:4n,executorFee:2n,maxIn:buy?67110n:S+2n,minOut:buy?S:66892n,maxPoolFee:67n}
 const q={input:buy?67108n:S,output:order.minOut,bookBound:buy?67335n:66665n,capacity:S,poolFee:67n,riskBps:3n,impactBps:3n}
 const p={kind:'swap',order,f:{pricedSize:S,ask:67000000n,bid:67000000n}}
 return {t:{kind:'swap',s,message:order,q,total:order.maxIn},p}
}
test('bilateral token conservation separates executor payment, pool reserves and donations',()=>{
 for(const buy of [false,true]){
  const {t,p}=swap(buy)
  const d=project(t,p)
  a.equal(d.after.fee,77n)
  a.equal(d.after.supply,s.supply)
  a.equal(d.after.nonce,s.nonce+1n)
  const before=[[s.x+5n,1n],[s.y+7n,2n]]
  const after=[[s.x+5n+(buy?-S:S),buy?1n:3n],[s.y+7n+(buy?67108n:-66892n),buy?4n:2n]]
  const out=conservation(t,p,d.after,before,after)
  a.equal(out.kind,buy?'buy':'sell')
  a.equal(out.liveCredit,0)
  for(const i of [0,1])for(const j of [0,1]){
   const bad=structuredClone(after)
   bad[i][j]++
   a.throws(()=>conservation(t,p,d.after,before,bad),/TOKEN_DELTA/)
  }
  for(const change of [{poolFee:66n},{bookBound:1n},{riskBps:48n},{capacity:S-1n},{input:t.q.input+1n}]){
   a.throws(()=>project({...t,q:{...t.q,...change}},p))
  }
 }
})
test('deposit recomputes minting, seed value, rounding, available funds and pause independently',()=>{
 const f={oracle:67000000n,infoPosition:0n}
 const p={kind:'join',a:S,b:67001n,f},t={kind:'join',s,n:S,a:S,b:67000n}
 const seeded={...s,x:0n,y:0n,supply:0n,shares:0n}
 a.equal(project({...t,s:seeded},p).after.supply,S)
 a.equal(project(t,p).after.supply,s.supply+S)
 a.throws(()=>project({...t,n:S+1n},p),/MINT/)
 a.throws(()=>project({...t,s:{...s,paused:true}},p),/PAUSED/)
 a.throws(()=>project({...t,s:seeded},{...p,f:{...f,infoPosition:-1n}}),/SEED/)
 a.throws(()=>project({...t,s:{...s,a:S-1n}},p),/RESERVES/)
 const z={...s,x:13n,y:11n,supply:7n,shares:3n}
 a.equal(project({...t,s:z,n:2n,a:4n,b:4n},{...p,a:4n,b:5n}).lp,2n)
})
test('paused withdrawals work without a price packet and exhaust both reserves exactly',()=>{
 const p={kind:'exit',shares:3n}
 const t={kind:'exit',s:{...s,x:12n,y:17n,supply:7n,shares:7n,paused:true},approvals:[],n:3n,a:5n,b:7n}
 const partial=project(t,p)
 const remaining=project({...t,s:partial.after,n:4n,a:7n,b:10n},{...p,shares:4n})
 a.equal(remaining.after.x+remaining.after.y+remaining.after.supply,0n)
 a.equal(remaining.after.a-s.a,12n)
 a.equal(remaining.after.b-s.b,17n)
 a.throws(()=>project({...t,a:6n},p),/REDEMPTION/)
 a.throws(()=>project({...t,approvals:[{}]},p),/LP_BALANCE/)
})
test('read-only panel accepts no executable terms and never forwards a confirmation',async()=>{
 const service={chain:99901,label:'test',readOnly:true,submissionEnabled:false,state:async()=>({shares:'1',balances:'',hedge:'',activity:''}),
  review:async()=>({until:Date.now()+5000,readOnly:true,submissionEnabled:false,summary:'unit'})}
 const view=audited(service)
 a.equal((await view.review('exit','1','')).action,'Read only')
 a.equal((await view.state()).shares,'1')
 await a.rejects(view.confirm(),/Review only/)
 a.throws(()=>audited({...service,send:()=>{}}))
 await a.rejects(audited({...service,review:async()=>({...await service.review(),tx:{}})}).review('exit','1',''))
 const rpc={}
 a.throws(()=>economy({config:{chain:99901,mode:'SIGNED'},sources:[{origin:'a',rpc},{origin:'b',rpc}]}),/ECONOMIC_SCOPE/)
})
