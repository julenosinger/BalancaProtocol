'use strict'
// Check restart behaviour against a real, in-memory SQLite database without
// network, private services, a real order signature or any broadcast method.
const {DatabaseSync}=require('node:sqlite')
const E=require('../../vault/node_modules/ethers')
const assert=require('node:assert/strict')
const c=require('./release.json'),p=require('./acceptance.json')
const {terms,encode}=require('../../vault/intent239.cjs')
const a=require('./acceptance-expiry.cjs')
const net=require('./network.cjs')
const {make}=require('./engine.cjs')
const data=[{"owner":"0x6903eB5d8796f60554f8AD9cfD64C920F6230C57","nonce":0,"block":32129791,"hash":"0x3043473c7b809c5290b4852becac847eca4423bcaa77c5b173013f9fffbbece2","blockHash":"0x88019fd460c59e2ea83d28a966a6d29b510c2976c8ddf1efad3f9d51574f7a64","gasCost":"28881648000000","included":1},{"owner":"0x6903eB5d8796f60554f8AD9cfD64C920F6230C57","nonce":1,"block":32129814,"hash":"0x022d4e4bf0a73ca9f95d3babe2b382a411ed3ce903f40136bf75cab78e0ac8c1","blockHash":"0x1b64e2f8391ec6f25727ec75f30a35e2390162048e8f1d9e0eeec9d4b4e70d41","gasCost":"26760414000000","included":1},{"owner":"0x003337e5FC6E292518Fe382F549ea3233e5Cc98a","nonce":0,"block":32129802,"hash":"0xb88fad1f1713f09414a01c8acde357c708df7838fe45d836b970362436c3e896","blockHash":"0xad914543a45dc3b3027c7485b9abc699e4af3049fe3712c8be84229236d2fd0d","gasCost":"28231851000000","included":1}]
const db=new DatabaseSync(':memory:')
const sql={}
sql.exec=(s,...args)=>{
 const values=db.prepare(s).all(...args)
 return {toArray:()=>values}
}
const exec=(s,...args)=>sql.exec(s,...args).toArray()
const put=(k,v)=>exec('INSERT INTO journal VALUES (?,?)',k,JSON.stringify(v))
const get=k=>JSON.parse(exec('SELECT body FROM journal WHERE k=?',k)[0]?.body||'null')
const key=E.Wallet.createRandom()
c.executor=key.address
const owner=p.addresses[1]
const intent=terms({...c,executorFees:['500000000000000','50000']},owner,{
 buy:false,size:p.trade,budget:2500000000000000n,minOut:p.sellMin,maxPoolFee:'180'
},{nonce:0,marketNonce:0,timestamp:100,paused:false})
const {digest}=encode(c,intent)
const config={MODE:'ACCEPTANCE',EXECUTOR_239_ADDRESS:key.address,EXECUTOR_239_GAS_KEY:key.privateKey,RETIRE_ID:digest}
const hosts=[{},{}]
const service=env=>make(sql,env,hosts)
async function main(){
 const run=service(config)
 put('order/'+owner,{intent,digest})
 put('funding',{source:E.id('mock')})
 put('stop',{at:101,reason:'ACCEPTANCE_FAILED'})
 ;['wrap','approve-sell','approve-buy'].forEach((k,j)=>put('setup/'+k,data[j]))
 exec("INSERT INTO queue VALUES(?,?,?,?,?,'REFUSED',NULL,1,0,?)",digest,[c.chain,c.router,key.address].join('/'),owner,'0','{}',JSON.stringify({reason:'PROOF_REFUSED'}))
 exec("INSERT INTO timings239(id,proofStart) VALUES(?,100)",digest)
 assert(!run.active())
 let finals=0
 a.proven=async()=>{finals++;return null}
 const cold=service({...config,RETIRE_ID:undefined})
 await cold.advance()
 assert(!cold.active()&&!get('retired-sale')&&!finals)
 await run.advance()
 assert(!run.active()&&!get('retired-sale')&&finals===1)
 assert.equal(get('retirement-progress').reason,'FINALITY_PENDING')
 net.book=async()=>({})
 a.proven=async(_r,expiry)=>{finals++;assert.equal(expiry,400);return {height:800,stamp:401,hash:E.id('later')}}
 await service(config).advance()
 assert.equal(get('retired-sale')?.digest,digest)
 assert(get('stop')&&get('order/'+owner).digest===digest)
 assert.equal(get('replacement/'+owner),null)
 assert.equal(exec('SELECT stage FROM queue')[0].stage,'REFUSED')
 assert.equal(finals,2)
 assert(service(config).active())
 assert(!service({...config,RETIRE_ID:E.id('different')}).active())
 put('stop/second',{reason:'ACCEPTANCE_FAILED'})
 const stopped=service(config)
 await stopped.advance()
 assert(!stopped.active()&&stopped.delay()===null&&finals===2)
 console.log('PASS_RETIREMENT only approved digest after expiry, restart and later stop preserved')
}
main().catch(e=>{console.error(e.message,e.stack?.split('\n').slice(1,3));process.exitCode=1}).finally(()=>db.close())
