'use strict'
// Independent integer arithmetic on the pinned finalized sample. No live tariff.
const ensure=ok=>{if(!ok)throw Error('VECTOR_MISMATCH')}
const max=(x,y)=>x>y?x:y
function up(x,y){ensure(x>0n&&y>0n);return 1n+(x-1n)/y}
const uint=s=>{ensure(typeof s==='string'&&/^[1-9][0-9]{0,76}$/.test(s));return BigInt(s)}
function independent({number,hash,balance,records},archive){
 ensure(number===32750801&&hash==='0x0bfe994bf1673242e2f6704268a4a77fae8d8eaf163d73d15a3ce1f1be848685')
 ensure(records.length===12&&balance.nonce==='12')
 const seen=new Set(),accounts=[[],[]],fees=[0n,0n],paid=[0n,0n]
 const ceiling=719940000000000n,conversion=60000000000000n
 let native=4000000000000000n,base=0n,prev=0,wrap=0n
 for(const [n,r] of records.entries()){
  ensure(r.nonce===n&&r.confirmed===true&&r.stage==='FINALIZED'&&
   Number.isSafeInteger(r.block)&&r.block>prev&&r.block<=number&&!seen.has(r.hash))
  for(const h of [r.hash,r.blockHash])ensure(/^0x[a-f0-9]{64}$/.test(h)&&BigInt(h)>0n)
  prev=r.block;seen.add(r.hash)
  const gas=uint(r.gas),cost=uint(r.cost),limit=uint(r.limit)
  ensure(gas<=limit&&cost===gas*uint(r.price)&&uint(r.ceiling)===limit*uint(r.maxFee)&&
   uint(r.price)<=uint(r.maxFee)&&native>=cost)
  native-=cost
  if(n===6||n===8){
   ensure(r.kind==='unwrap'&&uint(r.amount)<=base&&uint(r.amount)-cost===uint(r.net))
   base-=uint(r.amount);native+=uint(r.amount);paid[0]+=cost
   wrap=max(wrap,gas)
  }else{
   ensure(r.kind==='settle'&&typeof r.buy==='boolean')
   const side=Number(r.buy),fee=uint(r.fee)
   fees[side]+=fee;paid[side]+=cost
   if(!side)base+=fee
   accounts[side].push({n,gas,limit})
  }
 }
 ensure(uint(balance.native)===native&&uint(balance.whype)===base&&uint(balance.usdc)===fees[1])
 ensure(native>=ceiling+840000000000000n+conversion&&wrap===47898n)
 const convert=x=>up(x*320000n,2960000000000000n)
 ensure(fees[0]>=paid[0]+conversion&&fees[1]>=convert(paid[1]))
 const stress=[max(0n,paid[0]+ceiling+conversion-fees[0]),max(0n,convert(paid[1]+ceiling)-fees[1])]
 ensure(stress.join('/')==='0/17453')
 const units=accounts.map((rows,k)=>{
   const tail=rows.slice(-3)
   ensure(tail.map(x=>x.n).join('/')===['7/9/11','2/5/10'][k])
   const samples=tail.map(({gas,limit})=>{
     const raw=limit*20n/23n
     ensure(up(raw*23n,20n)===limit)
     return {gas,raw,ppm:up(gas*1000000n,raw)}
   })
   const us=samples.map(x=>x.ppm),peak=us.reduce(max),maxRaw=samples.map(x=>x.raw).reduce(max)
   ensure(peak-us.reduce((x,y)=>x<y?x:y)<=10000n&&maxRaw===[877334n,963462n][k]&&peak===[779300n,779488n][k])
   return max(up(maxRaw*peak,1000000n),samples.map(x=>x.gas).reduce(max))
 })
 ensure(units.join('/')==='683707/751008')
 const checkPrice=p=>{ensure(p>0n&&p<=507000000n);return p}
 const cases=[]
 for(const q of archive.probe.flat().filter(x=>/^QUOTE [0-9]+ 2312A /.test(x))){
   const [, , ,fee,gas]=q.split(' ')
   const [a,b]=gas.split('/').map(uint)
   const p=checkPrice(a/units[0])
   ensure(gas===units.map(n=>n*p).join('/')&&a===p*units[0]&&b===p*units[1])
   ensure(fee===[max(stress[0],a+p*wrap),max(stress[1],convert(b))].join('/'))
   cases.push([p,fee,gas])
 }
 ensure(cases.length===3&&new Set(cases.map(c=>c[0])).size===2)
 // Predict buy from sale only. This consistency check does not observe gas.
 const unique=new Set()
 ensure(archive.windows.length===2)
 archive.windows.forEach(({feePairsByFrequency,feeReads,feeErrors},i)=>{
   ensure(feeReads===[68,75][i]&&feeErrors===[34,42][i])
   let count=0
   for(const [pair,n] of Object.entries(feePairsByFrequency)){
     ensure(Number.isSafeInteger(n)&&n>0)
     const p=checkPrice(uint(pair.split('/')[0])/(units[0]+wrap))
     ensure([max(stress[0],p*(units[0]+wrap)),max(stress[1],convert(p*units[1]))].join('/')===pair)
     count+=n;unique.add(pair)
   }
   ensure(count===feeReads-feeErrors)
 })
 ensure(unique.size===10)
 return {cases,units,stress,projectionOnly:true}
}
module.exports={independent}
