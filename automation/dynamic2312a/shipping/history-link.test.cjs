'use strict'
// End-to-end unit fixtures: private loopback with a disposable CA, no DNS.
// Only the provider's outbound Info socket is mocked. The authority, lease,
// gateway, mTLS peers, nonce checks, parser and receipt verifier are real.
const {test,after}=require('node:test')
const a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {execFileSync}=require('node:child_process')
const {createHash,X509Certificate}=require('node:crypto')
const https=require('node:https'),wire=https.request.bind(https)
const {pathToFileURL}=require('node:url')
const {projects,compile}=require('./capacity-build.cjs')
const {identities,intercept}=require('./capacity-wire.cjs')
const root=fs.mkdtempSync(path.join(os.tmpdir(),'history-link-'))
after(()=>fs.rmSync(root,{recursive:true,force:true}))
const file=k=>path.join(root,k),managed=k=>pathToFileURL(file(k)).href
fs.writeFileSync(file('history-archive.mjs'),compile()['history-archive.mjs'],{flag:'wx'})
require('./capacity-provider.cjs').build(root)
require('./history-link.cjs').build(root,root)
const {createArchiveLink}=require(file('history-link.cjs'))
const accounts=Object.fromEntries(Object.entries(projects().scopes).map(([net,p])=>[net,p.roles.account]))
const host='archive-2312a.internal',peer='archive-gateway-2312a.internal'
const openssl=(...args)=>execFileSync('openssl',args,{cwd:root,stdio:'ignore',timeout:10000})
function requestKey(name,cn,...extra){
 openssl('req','-new','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes',
  '-keyout',name+'.key','-subj','/CN='+cn,...extra)
}
requestKey('ca','isolated-history-test','-x509','-days','1','-addext','basicConstraints=critical,CA:TRUE','-out','ca.crt')
const ca=fs.readFileSync(file('ca.crt'))
function pair(name,cn,n){
 requestKey(name,cn,'-out',name+'.csr')
 fs.writeFileSync(file(name+'.ext'),'subjectAltName=DNS:'+cn+'\nbasicConstraints=critical,CA:FALSE\nextendedKeyUsage='+(name==='node'?'serverAuth':'clientAuth')+'\n')
 openssl('x509','-req','-days','1','-in',name+'.csr','-CA','ca.crt','-CAkey','ca.key',
  '-set_serial',String(n),'-extfile',name+'.ext','-out',name+'.crt')
 const cert=fs.readFileSync(file(name+'.crt')),key=fs.readFileSync(file(name+'.key'))
 return {cert,key,pin:createHash('sha256').update(new X509Certificate(cert).raw).digest('hex')}
}
const server=pair('node',host,2),gateway=pair('gateway',peer,3),other=pair('other',peer,4)
const config=packet=>({packet,reviewerSha256:packet.reviewerSha256,serverPin:server.pin,
 clientPin:gateway.pin,key:server.key,cert:server.cert,ca,bind:'127.0.0.1',port:0})
async function endpoint(t,packet){
 const node=await createArchiveLink(config(packet))
 const {address,port}=await node.open()
 t.after(()=>node.close())
 a.equal(address,'127.0.0.1')
 await a.rejects(node.open())
 const events=[]
 function invoke(url,init,who=gateway,extra={}){
  const u=new URL(url)
  a.equal(u.origin,'https://'+host)
  const body=Buffer.from(init.body)
  events.push({url,body:body.toString(),headers:init.headers})
  return new Promise((resolve,reject)=>{
   const req=wire({hostname:address,port,servername:host,agent:false,method:'POST',path:u.pathname+u.search,
    key:who.key,cert:who.cert,ca,rejectUnauthorized:true,signal:init.signal,
    headers:{...init.headers,host,'content-length':body.length,...extra}},res=>{
    const parts=[]
    res.on('error',reject)
    res.on('data',chunk=>parts.push(chunk))
    res.on('end',()=>resolve(new Response(Buffer.concat(parts),{status:res.statusCode,headers:res.headers})))
   })
   req.on('error',reject)
   req.end(body)
  })
 }
 return {events,fetch:invoke}
}
const api=k=>k==='mainnet'?'https://api.hyperliquid.xyz/info':'https://api.hyperliquid-testnet.xyz/info'
function sample(network='mainnet'){
 const endTime=Date.now(),deadline=endTime+15000
 const body=JSON.stringify({type:'userNonFundingLedgerUpdates',user:accounts[network],startTime:endTime-86400000,endTime})
 const headers={'content-type':'application/json','x-archive-challenge':crypto.randomUUID(),'x-archive-deadline':String(deadline)}
 const init={headers,body,method:'POST',signal:AbortSignal.timeout(15000)}
 return {endTime,deadline,init,url:api(network)}
}
test('private pinning rejects wildcard or public listeners, foreign pin, absent or wrong client',async t=>{
 const packet=await identities(accounts)
 for(const change of [{bind:'0.0.0.0',port:8443},{bind:'1.1.1.1',port:8443},{bind:'::',port:8443},
   {serverPin:other.pin},{reviewerSha256:'0'.repeat(64)},{clientPin:server.pin}])
  await a.rejects(createArchiveLink({...config(packet),...change}))
 const service=await endpoint(t,packet),info=intercept(t.mock)
 const url='https://'+host+'/v1/mainnet',init=sample().init
 await a.rejects(service.fetch(url,init,{}))
 a.equal((await service.fetch(url,init,other)).status,403)
 a.equal((await service.fetch(url+'?redirect=true',init)).status,403)
 a.equal((await service.fetch(url,init,gateway,{authorization:'denied'})).status,403)
 a.equal((await service.fetch(url,init,gateway,{cookie:'denied'})).status,403)
 a.equal(info.calls.length,0)
})
test('gateway signature verification over private mTLS preserves exact bytes for each network',async t=>{
 const packet=await identities(accounts),service=await endpoint(t,packet),info=intercept(t.mock)
 const {default:archive,archiveRoute}=await import(managed('history-archive.mjs'))
 const {default:worker}=await import(managed('history-link.mjs'))
 const upstream={fetch:(u,o)=>worker.fetch(new Request(u,o),{ARCHIVE_VPC:service})}
 const env={ARCHIVE_TRUST:packet.trust,ARCHIVE_CAPACITY:{fetch(){}},
  ARCHIVE_EGRESS:{fetch:(u,o)=>archive.fetch(new Request(u,o),{ARCHIVE_TRUST:packet.trust,ARCHIVE_UPSTREAM:upstream})}}
 for(const network of ['mainnet','testnet']){
  const {endTime,deadline,init,url}=sample(network)
  const link=archiveRoute(env,network,deadline)
  a.equal(await link.authorizeIsolation({network,deadline,signal:init.signal}),true)
  const result=await link.archive.send(url,init)
  a.equal(result.status,200)
  a.equal((await result.json())[0].time,endTime)
  a.equal(result.headers.has('x-archive-receipt'),false)
  await a.rejects(link.archive.send(url,init))
  const got=service.events.at(-1)
  a.equal(got.url,'https://'+host+'/v1/'+network)
  a.equal(got.headers['x-archive-deadline'],String(deadline))
  a.equal(got.body,init.body)
  a.equal(info.calls.at(-1).b,init.body)
  a.equal(info.calls.at(-1).u,url)
  a.equal((await service.fetch(got.url,{...init,headers:got.headers})).status,409)
 }
 a.equal(info.calls.length,2)
})
test('private transport propagates throttle once, rejects redirect, late input, extra headers and foreign URLs',async t=>{
 const packet=await identities(accounts),service=await endpoint(t,packet),info=intercept(t.mock)
 const {default:worker}=await import(managed('history-link.mjs'))
 const {init,url}=sample()
 const send=(u,o,vpc=service)=>worker.fetch(new Request(u,o),{ARCHIVE_VPC:vpc})
 for(const headers of [{cookie:'bad'},{'x-forwarded-host':'other.invalid'},{'x-archive-deadline':String(Date.now()-1)}])
  a.equal((await send(url,{...init,headers:{...init.headers,...headers}})).status,403)
 a.equal((await send(url+'?query=1',init)).status,404)
 a.equal((await send(url,{...init,body:init.body+' '})).status,403)
 a.equal((await send(url,{...init,body:'x'.repeat(1025)})).status,403)
 a.equal((await send(url,init,{})).status,503)
 let redirects=0
 const r=await send(url,init,{fetch:async(u,o)=>{
  a.equal(o.redirect,'manual');redirects++
  return new Response(null,{status:302,headers:{location:url}})
 }})
 a.equal(r.status,503);a.equal(redirects,1)
 a.equal(service.events.length,0)
 info.mode='limit'
 const result=await send(url,init)
 a.equal(result.status,429)
 a.equal(result.headers.get('retry-after'),'9')
 a.equal(result.headers.get('x-archive-receipt'),null)
 a.equal(service.events.length,1);a.equal(info.calls.length,1)
})
