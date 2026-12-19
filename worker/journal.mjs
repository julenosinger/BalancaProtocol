import {verifyMessage,getAddress} from '../vault/node_modules/ethers/lib.esm/index.js'
import Settlement from '../execution/reconciliation.js'
import Registry from '../multi/registry.js'
const networks={'testnet':99801,'mainnet':99901,'arc-testnet':5042002,'arc-mainnet':5042,'hyperevm-testnet':998,'hyperevm-mainnet':999}
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('')
const check=(ok,reason='Invalid request')=>{if(!ok)throw Error(reason)}
function message(host,account,nonce,chain){
 return host+' wants you to sign in with your Ethereum account:\n'+getAddress(account)+'\n\nAccess only your Balanca operation journal. No funds or trading permission.\n\nURI: https://'+host+'\nVersion: 1\nChain ID: '+chain+'\nNonce: '+nonce+'\nIssued At: '+new Date(Number(nonce.slice(0,13))).toISOString()
}
const idPattern=/^[0-9a-f-]{36}$/
const safeWord=x=>typeof x==='string'&&/^0x[0-9a-f]{64}$/i.test(x)
const digits=x=>typeof x==='string'&&/^\d{1,78}$/.test(x)
function clean(r,scope){
 check(r&&idPattern.test(r.id)&&r.owner.toLowerCase()===scope.owner&&r.key===scope.key&&r.env===r.key.split('-').at(-1))
 check(digits(r.amount)&&BigInt(r.amount)>0n&&BigInt(r.amount).toString()===r.amount&&Number.isSafeInteger(r.block)&&Number.isSafeInteger(r.at))
 check(['deposit','reset allowance','approve','transfer'].includes(r.stage))
 check(['Signature requested','Deposit requested','Approval requested','Signed','Confirmation pending','Burn intent','Rejected','Finalized','Recovery required','Mint verified','Failed definitively','Expired · verify refund'].includes(r.state))
 const core={key:r.key,env:r.env,owner:scope.owner,stage:r.stage,block:r.block,recipient:getAddress(r.recipient).toLowerCase(),amount:r.amount,at:r.at}
 if(r.stage==='transfer'){
  const {maxBlockHeight,maxFee,spec}=r.intent
  check(safeWord(r.specHash)&&digits(maxBlockHeight)&&digits(maxFee)&&spec.version===1&&spec.hookData==='0x'&&spec.value===r.amount)
  const src=r.key.startsWith('arc-')?26:19
  check(spec.sourceDomain===src&&spec.destinationDomain===(src===26?19:26))
  const fields={version:1,sourceDomain:src,destinationDomain:spec.destinationDomain,value:spec.value,hookData:'0x'}
  for(const k of ['sourceContract','destinationContract','sourceToken','destinationToken','sourceDepositor','destinationRecipient','sourceSigner','destinationCaller','salt']){
   check(safeWord(spec[k]));fields[k]=spec[k]
  }
  core.specHash=r.specHash
  core.intent={maxBlockHeight,maxFee,spec:fields}
 }else check(core.recipient===scope.owner)
 const body={...core,id:r.id,state:r.state}
 for(const k of ['hash','transferId','nonce'])if(r[k]!=null){
  check(typeof r[k]==='string'&&(k==='hash'?safeWord(r[k]):k==='transferId'?/^[a-zA-Z0-9-]{8,100}$/.test(r[k]):/^0x[0-9a-f]{1,16}$/i.test(r[k])))
  body[k]=r[k]
 }
 return {core,body}
}
export async function journal(req,env){
 const reply=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
 try{
  const {host,origin}=new URL(req.url)
  check(req.method==='POST'&&req.headers.get('origin')===origin&&req.headers.get('content-type')==='application/json'&&Number(req.headers.get('content-length'))<=16384)
  const raw=await req.text()
  check(raw.length<=16384)
  const {action,owner,key,nonce,signature,row,version,id,cursor}=JSON.parse(raw)
  check(/^0x[0-9a-f]{40}$/.test(owner)&&Object.hasOwn(networks,key))
  const scope='balanca:v1:'+networks[key]+':'+key+':'+owner
  const now=Date.now(),db=env.DB
  const sql=(q,...p)=>db.prepare(q).bind(...p)
  if(action==='challenge'){
   const n=now+crypto.randomUUID().replaceAll('-','')
   await sql('DELETE FROM auth WHERE expires<?',now).run()
   await sql('INSERT INTO auth VALUES(?,?,?,?)',n,scope,now+120000,'nonce').run()
   return reply({nonce:n,message:message(host,owner,n,networks[key])})
  }
  if(action==='login'){
   check(/^\d{13}[0-9a-f]{32}$/.test(nonce)&&verifyMessage(message(host,owner,nonce,networks[key]),signature).toLowerCase()===owner)
   const x=await sql("DELETE FROM auth WHERE id=? AND owner=? AND kind='nonce' AND expires>?",nonce,scope,now).run()
   check(x.meta.changes===1)
   const token=crypto.randomUUID()+crypto.randomUUID()
   await sql('INSERT INTO auth VALUES(?,?,?,?)',await digest(token),scope,now+900000,'session').run()
   return reply({token})
  }
  const token=await digest(req.headers.get('authorization')||'')
  if(!await sql("SELECT id FROM auth WHERE id=? AND owner=? AND kind='session' AND expires>?",token,scope,now).first())return reply({error:'Authenticate this account and chain'},401)
  if(action==='list'||action==='audit'){
   if(action==='audit')check(idPattern.test(id))
   const rows=action==='list'?await sql('SELECT * FROM operations WHERE scope=? AND id>? ORDER BY id LIMIT 100',scope,cursor||'').all():
    await sql('SELECT * FROM audit WHERE scope=? AND id=? ORDER BY version DESC LIMIT 100',scope,id).all()
   return reply({rows:rows.results.map(r=>({row:JSON.parse(r.body),version:r.version,changed:r.changed,intentHash:r.intent}))})
  }
  check(action==='write'&&Number.isSafeInteger(version)&&version>=0)
  const {core,body}=clean(row,{owner,key})
  const intent=await digest(scope+JSON.stringify(core))
  const owned=await digest(scope+
   (core.stage==='transfer'?core.recipient+core.amount:core.stage==='deposit'?'deposit'+core.amount:'approval'))
  const prev=await sql('SELECT * FROM operations WHERE scope=? AND id=?',scope,row.id).first()
  const prior=prev?JSON.parse(prev.body):null
  let guard=owned
  if(prev){
   check(prev.intent===intent)
   const {serverAnchor,proof,...submitted}=prior
   if(JSON.stringify(submitted)===JSON.stringify(body))return reply({version:prev.version,intentHash:intent,duplicate:true})
   check(prev.version===version&&prev.guard===owned)
   check(!prior.nonce||prior.nonce===body.nonce)
   check(!prior.transferId||prior.transferId===body.transferId)
   check(!prior.hash||prior.hash===body.hash||prior.nonce&&body.hash&&body.state==='Finalized')
   body.serverAnchor=serverAnchor
  }else{
   check(version===0&&['Deposit requested','Signature requested','Approval requested'].includes(body.state))
   check(!body.hash&&!body.transferId&&!body.nonce)
   const c=Registry.get(key),call=Registry.rpc(c,AbortSignal.timeout(12000))
   const anchor=await Registry.block(c,call)
   body.serverAnchor={height:anchor.height,hash:anchor.hash}
  }
  if(['Finalized','Failed definitively'].includes(body.state)){
   check(prior&&prior.serverAnchor&& (prior.hash||prior.transferId))
   const signal=AbortSignal.timeout(20000),c=Registry.get(key),call=Registry.rpc(c,signal)
   const b=await call('eth_getBlockByNumber',['0x'+prior.serverAnchor.height.toString(16),false])
   check(b.hash===prior.serverAnchor.hash)
   if(prior.hash&&body.hash&&prior.hash!==body.hash){
    const original=await call('eth_getTransactionByHash',[prior.hash])
    check(original&&original.hash.toLowerCase()===prior.hash.toLowerCase()&&original.from.toLowerCase()===owner&&original.nonce===prior.nonce)
   }
   const result=await Settlement.reconcile(prior,signal,body.hash,body.stage==='transfer'?body.transferId:body.hash)
   check(result.state===body.state&&result.source&&BigInt(result.source.height)>BigInt(prior.serverAnchor.height))
   if(body.stage==='transfer')check(result.destination&&result.transferId===body.transferId)
   body.proof=result.source.hash.toLowerCase()
   guard=null
  }
  // A client may claim a wallet rejection, but that is not chain evidence.
  if(body.state==='Rejected')body.state='Recovery required'
  const record=JSON.stringify(body)
  const out=prev?await sql('UPDATE OR IGNORE operations SET body=?,guard=?,version=version+1,changed=? WHERE scope=? AND id=? AND version=? AND intent=?',record,guard,now,scope,row.id,version,intent).run():
   await sql('INSERT OR IGNORE INTO operations VALUES(?,?,?,?,1,?,?)',scope,row.id,intent,guard,record,now).run()
  if(!(out.meta.changes>0))return reply({error:'Unresolved or concurrent operation. Sync before proceeding.'},409)
  return reply({version:version+1,intentHash:intent})
 }catch{return reply({error:'Request rejected. Verify scope and refresh the journal.'},400)}
}
