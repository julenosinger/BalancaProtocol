'use strict'
// Public, non-executable regression vector for the legacy fee reader.
// This file has no provider, wallet, authorization, journal or quote endpoint.
// Never import records from this market into the segregated dynamic pool.
const fs=require('node:fs'),path=require('node:path')
const {createHash}=require('node:crypto')
function pinned(file,hash){
 const b=fs.readFileSync(path.resolve(__dirname,'../..',file))
 if(createHash('sha256').update(b).digest('hex')!==hash)throw Error('EVIDENCE_DRIFT')
 return b
}
function history(){
 pinned('automation/live2312a/policy.cjs','b1fdd01e2042b9a649cf82e27d2315054c33a9c8fbac868ed3d4a54dfe76ad03')
 pinned('automation/live239/release.json','5459af562dac78def6b5628dfcae677ed56ee48b1e1e1840d576cc9249278335')
 const f=JSON.parse(pinned('reports/prommx-2312/FINALIZED-SAMPLE.json','a21fff8601fc9aa6a04e9c3b2ad36390b1ca788a80bfe155a5a193600261ea1f'))
 const a=JSON.parse(pinned('reports/prommx-2312a/ACTIVATION.json','654fadbebe86317bba4d2c410d203b66c1d21e04625302f31835f1c4b3b75021')).published
 const {reconcile}=require('../live2311/ledger2311a.cjs')
 return {ledger:reconcile(f.records,f.balance,f.balance.nonce),records:f.records,archive:a}
}
function replay(){
 const {ledger,records,archive}=history(),{table}=require('../live2312a/policy.cjs')
 const pairs=new Set(),grid=new Set()
 const requireOk=ok=>{if(!ok)throw Error('ARCHIVE_MISMATCH')}
 const check=(price,fees,gas)=>{
   const rows=table(ledger,records,price)
   requireOk(rows.map(r=>String(r.expected)).join('/')===gas&&rows.map(r=>String(r.fee)).join('/')===fees)
 }
 // These are declared test prices. They are not observations of current gas.
 const cases=[
   [500000000n,'365802500000000/40596','341853500000000/375504000000000'],
   [500050000n,'365839080250000/40600','341887685350000/375541550400000']
 ]
 const quotes=archive.probe.flat().filter(s=>/^QUOTE [0-9]+ 2312A /.test(s))
 requireOk(quotes.length===3)
 for(const example of cases){
   check(...example)
   requireOk(quotes.some(q=>q.split(' ').slice(3,5).join(' ')===example.slice(1).join(' ')))
 }
 for(const q of quotes)requireOk(cases.some(example=>q.split(' ').slice(3,5).join(' ')===example.slice(1).join(' ')))
 for(let price=500000000n;price<=507000000n;price+=50000n)
   grid.add(table(ledger,records,price).map(x=>String(x.fee)).join('/'))
 let attempts=0,errors=0
 for(const w of archive.windows){
   const entries=Object.entries(w.feePairsByFrequency)
   requireOk(entries.reduce((sum,[,n])=>sum+n,0)===w.feeReads-w.feeErrors)
   for(const [pair] of entries){requireOk(grid.has(pair));pairs.add(pair)}
   attempts+=w.feeReads;errors+=w.feeErrors
 }
 requireOk(records.length===12&&pairs.size===10&&attempts===143&&errors===76)
 return Object.freeze({result:'HISTORICAL_POLICY_ONLY',receipts:records.length,quoteChecks:quotes.length,
   pairs:pairs.size,attempts,errors,matchedReads:attempts-errors,executable:false,certified:0,deploymentAllowed:false})
}
module.exports={history,replay}
