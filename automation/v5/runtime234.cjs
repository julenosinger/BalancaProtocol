'use strict'
// Build time only. Public operational data uses the exact approved manifest.
// No private keys, accounts from the browser or creation payloads are required.
const {readFileSync}=require('node:fs')
const {compiler,generate}=require('./portable232.cjs')
const {record,pinned}=require('./releases234.cjs')
function plans(){
 const art=compiler(readFileSync(__dirname+'/compiler232.json','utf8'))
 return Object.fromEntries(['testnet','mainnet'].map(key=>{
  const chain=key==='mainnet'?99901:99801
  const r=record(chain),p=generate(key,r.input,art,r.price)
  pinned(chain,p)
  return [key,p]
 }))
}
function reader(){
 const {AtomicAMM,AtomicMandate}=require('./compiler232.json')
 return {art:{AtomicAMM:{abi:AtomicAMM.abi},AtomicMandate:{abi:AtomicMandate.abi}},plans:
  Object.fromEntries(Object.entries(plans()).map(([key,p])=>[key,{...p,actions:p.actions.map(({data,...item})=>item)}]))}
}
module.exports={plans,reader}
