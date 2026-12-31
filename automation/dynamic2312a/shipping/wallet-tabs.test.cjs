'use strict'
// Run the production wallet mount with a controlled public display adapter.
// There is no web3 provider or transaction API in this fixture.
const {test}=require('node:test'),a=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const {walletScope}=require('./startup.cjs')
function view(){
 let code=fs.readFileSync(path.resolve(__dirname,'../../../vault/swap-wallet.cjs'),'utf8')
 walletScope((file,patch)=>{
  a.equal(file,'vault/swap-wallet.cjs')
  for(const [s,t] of patch){
   a.equal(code.split(s).length,2,s)
   code=code.replace(s,()=>t)
  }
 })
 const controls={},jobs=[]
 const node=()=>({value:'',textContent:'',children:[],firstElementChild:{},parentElement:{after(){}},
  querySelector:()=>node(),querySelectorAll:()=>[{},{}],classList:{contains:()=>false},
  after(){},append(){},remove(){},contains(){return false},toggleAttribute(){}})
 const $=id=>controls[id]??=node()
 const document={createElement:node,getElementById:$,documentElement:{},addEventListener(){}}
 let now=100000
 const s={owner:'A',tab:'homeTab',enabled:true,c:{key:'mainnet',chain:99901}}
 const ctx={document,AbortController,Date:{now:()=>now},performance:{now:()=>now},
  ChainRegistry:{get:()=>s.c},setInterval(){},queueMicrotask,
  refresh:(r,c,owner,signal)=>new Promise((resolve,reject)=>jobs.push({signal,resolve,reject,owner})),
  amount:()=>0n,fmt:String,valid:time=>Number.isSafeInteger(time)&&now-time<15000,
  read:()=>s}
 const start=code.indexOf('function display(')
 a.ok(start>0)
 const ui=vm.runInNewContext(code.slice(start,code.indexOf('module.exports='))+'\nmount(read)',ctx)
 const resolve=(i,n)=>jobs[i].resolve({block:{height:i+1,time:now},base:{balance:n},quote:{balance:2n},native:3n})
 return {s,jobs,ui,resolve,$,advance:n=>{now+=n},go(tab){s.tab=tab;ui.sync()}}
}
const flush=()=>new Promise(r=>setImmediate(r))
test('wallet balance follows the same V5 account across forms, never a quote or a stale checkpoint',async()=>{
 const v=view()
 v.ui.sync()
 v.go('tradeTab')
 v.go('homeTab')
 a.equal(v.jobs.length,1)
 a.equal(v.jobs[0].signal.aborted,false)
 v.go('tradeTab')
 v.resolve(0,9n)
 await flush()
 a.equal(v.$('swapWalletWHYPE').textContent,'9')
 v.ui.show({w:{from:'A',balance:10n},atomic:{buy:false},required:1n,until:101000},
  {c:v.s.c,b:{height:2,time:100000}})
 a.equal(v.$('swapWalletWHYPE').textContent,'10')
 v.go('homeTab')
 a.equal(v.$('swapWalletWHYPE').textContent,'9')
 v.advance(8499)
 v.go('tradeTab')
 a.equal(v.jobs.length,1)
 v.advance(1)
 v.go('homeTab')
 a.equal(v.jobs.length,2)
 v.advance(6600)
 v.go('tradeTab')
 a.match(v.$('swapWalletWHYPE').textContent,/stale/)
 v.ui.reset()
 a.equal(v.jobs[1].signal.aborted,true)
 a.equal(v.jobs.length,3)
})
test('switching forms respects backoff, changing identity aborts the pending snapshot',async()=>{
 const v=view()
 v.ui.sync()
 v.jobs[0].reject(Error('BUSY'))
 await flush()
 v.advance(1499)
 v.go('tradeTab')
 a.equal(v.jobs.length,1)
 v.advance(1)
 v.go('homeTab')
 a.equal(v.jobs.length,2)
 v.s.owner='B'
 v.ui.sync()
 a.equal(v.jobs[1].signal.aborted,true)
 v.resolve(1,23n)
 await flush()
 a.equal(v.$('swapWalletWHYPE').textContent,'Checking…')
 v.s.c={key:'testnet',chain:99801}
 v.ui.sync()
 a.equal(v.jobs[2].signal.aborted,true)
 v.go('other')
 a.equal(v.jobs[3].signal.aborted,true)
 a.equal(v.jobs.length,4)
})
