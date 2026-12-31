'use strict'
// Node 22+ private origin. The two approved DER SHA-256 certificate pins
// come from a reviewed inventory outside the enrollment packet. Never put
// an enrollment, leaf, TLS key, receipt or body in the release or logs.
const https=require('node:https')
const {X509Certificate,createHash}=require('node:crypto')
const {isIPv4}=require('node:net')
const host='archive-2312a.internal',client='archive-gateway-2312a.internal'
const challenge='x-archive-challenge',ttl='x-archive-deadline',receipt='x-archive-receipt'
const allowed=new Set([challenge,ttl,'host','content-type','content-length','accept','accept-encoding',
 'connection','user-agent','cf-ray','cf-connecting-ip','cf-visitor','cdn-loop','x-forwarded-for','x-forwarded-proto','traceparent'])
const check=ok=>{if(!ok)throw Error('ARCHIVE_LINK')}
function leaf(cert,name,pin){
 check(cert instanceof X509Certificate&&!cert.ca&&/^[0-9a-f]{64}$/.test(pin))
 check(createHash('sha256').update(cert.raw).digest('hex')===pin)
 check(cert.checkHost(name,{subject:'never',wildcards:false,partialWildcards:false,multiLabelWildcards:false})===name)
 check(Date.parse(cert.validFrom)<=Date.now()&&Date.now()<Date.parse(cert.validTo))
}
function local(x){
 return typeof x==='string'&&isIPv4(x)&&/^(?:10\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.|127\.0\.0\.1$)/.test(x)
}
function authenticate(req,bind,clientPin,serverPin){
 const s=req.socket
 check(s.encrypted&&s.authorized&&s.servername===host&&s.localAddress===bind)
 leaf(s.getX509Certificate(),host,serverPin)
 leaf(s.getPeerX509Certificate(),client,clientPin)
 check(req.method==='POST'&&req.httpVersion==='1.1'&&req.headers.host===host)
 const names=new Set()
 for(let i=0;i<req.rawHeaders.length;i+=2){
  const k=req.rawHeaders[i].toLowerCase()
  check(allowed.has(k)&&!names.has(k))
  names.add(k)
 }
 const h=req.headers
 check(!h.connection||/^(close|keep-alive)$/i.test(h.connection))
 check(!h['x-forwarded-proto']||h['x-forwarded-proto']==='https')
 check(h['content-type']==='application/json'&&/^[1-9]\d{0,3}$/.test(h['content-length'])&&+h['content-length']<=1024)
 check(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(h[challenge])&&/^\d{13}$/.test(h[ttl]))
 return req.url==='/v1/mainnet'?'https://api.hyperliquid.xyz/info':
  req.url==='/v1/testnet'?'https://api.hyperliquid-testnet.xyz/info':null
}
async function receive(adapter,req,res,bind,clientPin,serverPin){
 const fail=(status,hint)=>{
  if(res.destroyed||res.writableEnded)return
  if(res.headersSent){res.destroy();return}
  res.writeHead(status,{'cache-control':'no-store',connection:'close','content-length':0,...(hint?{'retry-after':hint}:{})})
  res.end()
 }
 let url
 try{url=authenticate(req,bind,clientPin,serverPin);check(url)}catch{return fail(403)}
 const h=req.headers,now=Date.now(),deadline=Number(h[ttl])
 if(deadline<=now||deadline-now>125000)return fail(403)
 const ctrl=new AbortController()
 const cancel=()=>ctrl.abort()
 const timer=setTimeout(()=>{cancel();if(!req.complete)req.destroy()},deadline-now)
 res.once('close',cancel)
 try{
  let n=0
  const parts=[]
  for await(const chunk of req){
   n+=chunk.length
   check(n<=1024&&!ctrl.signal.aborted)
   parts.push(chunk)
  }
  check(req.complete&&n===Number(h['content-length'])&&Date.now()<deadline&&!ctrl.signal.aborted)
  // One authenticated request, one attempt. Reconstruct only the three
  // approved headers. No client host, token or proxy metadata can escape.
  const result=await adapter.fetch(url,{method:'POST',signal:ctrl.signal,redirect:'manual',credentials:'omit',
   headers:{'content-type':'application/json',[challenge]:h[challenge],[ttl]:h[ttl]},body:Buffer.concat(parts,n)})
  const hint=result.headers.get('retry-after'),proof=result.headers.get(receipt)
  if(result.status!==200||result.redirected||hint!==null||!proof||!/^[a-zA-Z0-9+/]{86}==$/.test(proof)){
   await result.body?.cancel().catch(()=>{})
   return fail([403,409,429,503].includes(result.status)?result.status:503,hint)
  }
  const page=Buffer.from(await result.arrayBuffer())
  check(page.length>0&&page.length<=2097152&&Date.now()<deadline&&!ctrl.signal.aborted)
  res.writeHead(200,{'content-type':'application/json','content-length':page.length,
   'cache-control':'no-store',[receipt]:proof})
  res.end(page)
 }catch{fail(503)}
 finally{clearTimeout(timer);res.off('close',cancel)}
}
// Enrollment is checked by the original, compiled provider. Bind is the
// internal interface facing the tunnel, independent of the signed egress.
async function createArchiveLink({packet,reviewerSha256,cert,key,ca,clientPin,serverPin,bind,port=8443}){
 check(local(bind)&&Number.isInteger(port)&&(port===8443||port===0&&bind==='127.0.0.1'))
 check(cert&&key&&ca&&clientPin!==serverPin&&typeof clientPin==='string'&&/^[0-9a-f]{64}$/.test(clientPin))
 leaf(new X509Certificate(cert),host,serverPin)
 const {createProvider}=await import('./history-provider.mjs')
 const adapter=await createProvider(packet,reviewerSha256)
 const server=https.createServer({key,cert,ca,requestCert:true,rejectUnauthorized:true,minVersion:'TLSv1.2',
  ALPNProtocols:['http/1.1'],maxHeaderSize:8192,headersTimeout:5000,requestTimeout:125000,handshakeTimeout:5000},
  (req,res)=>{receive(adapter,req,res,bind,clientPin,serverPin).catch(()=>res.destroy())})
 server.maxHeadersCount=0
 server.maxConnections=16
 server.maxRequestsPerSocket=1
 server.on('checkContinue',(_req,res)=>{res.writeHead(417,{connection:'close'});res.end()})
 let started=false
 return Object.freeze({
  async open(){
   check(!started);started=true
   return new Promise((resolve,reject)=>{
    server.once('error',reject)
    server.listen({host:bind,port,exclusive:true},()=>resolve(server.address()))
   })
  },
  close(){return new Promise((resolve,reject)=>{
   server.close(err=>err?reject(err):resolve())
   server.closeAllConnections()
  })}
 })
}
module.exports={createArchiveLink}

// Build only in the checked-out tree. The release host uses Node built-ins
// and the previously compiled provider, with no npm or CLI dependency.
function build(privateDir,infraDir){
 const fs=require('node:fs'),path=require('node:path')
 const {projects}=require('./capacity-build.cjs')
 const accounts=Object.fromEntries(Object.entries(projects().scopes).map(([k,p])=>[k,p.roles.account]))
 const worker=fs.readFileSync(path.join(__dirname,'history-link.mjs'),'utf8')
 const node=fs.readFileSync(__filename,'utf8').split('// Build only in the checked-out tree.')[0]
 check(worker.split('ARCHIVE_ACCOUNTS').length===2&&Object.keys(accounts).length===2&&
  ['mainnet','testnet'].every(k=>/^0x[a-fA-F0-9]{40}$/.test(accounts[k])))
 check(fs.statSync(path.join(privateDir,'history-provider.mjs')).isFile()&&
  fs.statSync(path.join(infraDir,'history-archive.mjs')).isFile())
 fs.writeFileSync(path.join(privateDir,'history-link.cjs'),node,{flag:'wx',mode:0o600})
 fs.writeFileSync(path.join(infraDir,'history-link.mjs'),worker.replace('ARCHIVE_ACCOUNTS',JSON.stringify(accounts)),{flag:'wx',mode:0o600})
}
module.exports.build=build
if(require.main===module)build(...process.argv.slice(2))
