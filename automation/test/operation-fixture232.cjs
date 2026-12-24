'use strict'
// Local disposable identities and SQLite. This module is never bundled into Workers.
const E=require('../../vault/node_modules/ethers'),fs=require('node:fs')
const {DatabaseSync}=require('node:sqlite')
const O=require('../v5/operations232.cjs'),{roles}=require('../v5/quorum23.cjs')
const {leases}=require('../v5/lease232.cjs'),{journal}=require('../v5/challenge232.cjs')
const {empty,sample}=require('./pilot-fixture23.cjs')
const {generate,compiler}=require('../v5/portable232.cjs')
const art=compiler(fs.readFileSync(__dirname+'/../v5/compiler232.json','utf8'))
function setup(network){
 const input={...require('../v5/testnet23.json'),chain:network==='testnet'?99801:99901}
 const people={}
 for(const role of Object.keys(require('../v5/manifest23.json').roles)){
  people[role]=new E.Wallet(E.hexlify(E.randomBytes(32)))
  input[role]=people[role].address
 }
 const p=generate(network,input,art,'120000000')
 return {p,people}
}
function sqlite(){
 const db=new DatabaseSync(':memory:')
 for(const n of ['pilot-store23','leases232'])db.exec(fs.readFileSync(__dirname+'/../v5/'+n+'.sql','utf8'))
 const d1={prepare(sql){return {bind(...v){return {first:()=>db.prepare(sql).get(...v),run:()=>({meta:db.prepare(sql).run(...v)})}}}}}
 return {db,d1}
}
async function fixture(opts={}){
 const {p,people}=opts.p?opts:setup(opts.network||'testnet')
 const {db,d1}=sqlite()
 let now=opts.now||Date.now()
 const clock=()=>now,wait=async n=>{now+=n}
 const trader=opts.trader||p.roles.treasury
 const s={...p.limits,...empty(p,now,E.id('parent')),verified:true,planHash:p.planHash,paused:false,
  economicExposure:4000000000000000n,baseLedger:{available:4000000000000000n},quote:{available:5000000n},
  volumeDay:0,dailyVolume:0,trader,...opts.state}
 const buy=!!opts.buy,size='500000000000000'
 const row={purpose:'SWAP_ATOMIC',trader,buy:Number(buy),size,max_in:buy?'40000':size,min_out:buy?size:'30000',
  nonce:String(s.nonce),sequence:String(BigInt(s.sequence)+1n),revision:String(s.revision),...opts.policy}
 const g={plan:p.planHash,chain:p.chain,grant_id:E.hexlify(E.randomBytes(32)),begin_ms:now-1000,end_ms:now+120000,
  generation:1,finalized_hash:E.id('checkpoint'),finalized_number:'0x1',stopped:0,emergency_stop:0}
 const {domain,types,value}=O.permit(p,g,row)
 if(!opts.publicTrading)row.signature=await people.treasury.signTypedData(domain,types,value)
 const controls={},inputs={},services={}
 const readState=async()=>s
 for(const role of [...roles,'coordinator','operator']){
  controls[role]={...g,role}
  if(!opts.publicTrading)db.prepare('INSERT INTO v5_grant VALUES(?,?,?,?,?,?,?,?,?,0,0)').run(g.plan,g.chain,role,g.grant_id,g.begin_ms,g.end_ms,1,g.finalized_hash,g.finalized_number)
  if(!opts.publicTrading)db.prepare('INSERT INTO v5_policy VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(g.plan,g.chain,role,g.grant_id,row.purpose,row.trader,
   row.buy,row.size,row.max_in,row.min_out,row.nonce,row.sequence,row.revision,row.signature)
  const store=leases(d1,p,role,clock)
  const ownRead=async()=>{
   const x=sample(p,clock(),role==='witness')
   x.t.external.free=x.t.account.free=opts.free??'10000000'
   if(opts.edit)opts.edit(x,role)
   return x
  }
  inputs[role]={plan:p,role,clock,control:async()=>controls[role],wallet:people[role],
   readState,ownRead,canonical:async()=>true,store}
  if(roles.includes(role))services[role]=O.roleService(inputs[role])
 }
 const j=journal(d1,p,value,clock)
 const args={plan:p,permit:value,readState,services,clock,wait,save:j.save}
 return {p,people,inputs,controls,s,db,d1,clock,wait,args,services,g,row,v:value,j}
}
module.exports={fixture,sqlite,setup,art}
