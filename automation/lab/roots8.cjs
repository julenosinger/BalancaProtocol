'use strict'
// A separate navigation check for the seven historical roots and 2312A. Never request
// an API, execute content, attach cookies, follow external links or print queries.
const {setTimeout:wait}=require('node:timers/promises')
const {createHash}=require('node:crypto')
async function visit(name){
 const base='https://'+name+'.julenosinger.workers.dev'
 let current=new URL('/',base)
 const seen=new Set(),codes=[]
 for(let depth=0;depth<=2;depth++){
   current.hash=''
   if(current.origin!==base||current.username||current.password||
     !/^\/(?:index\.html|app\/?|dashboard\/?)?$/.test(current.pathname)||
     current.search.length>250||seen.has(current.href))throw Error('STOP')
   seen.add(current.href)
   await wait(1400)
   const r=await fetch(current,{redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(7500)})
   codes.push(r.status)
   if(r.status===200){
     if(!r.headers.get('content-type')?.includes('text/html'))throw Error('STOP')
     const b=Buffer.from(await r.arrayBuffer())
     if(b.length<256||!/<html[ >]/i.test(b.toString()))throw Error('STOP')
     console.log('DOCUMENT',name,codes.join('/'),createHash('sha256').update(b).digest('hex'))
     return
   }
   await r.body?.cancel()
   if(r.status!==302||!r.headers.get('location'))throw Error('STOP')
   current=new URL(r.headers.get('location'),current)
 }
 throw Error('STOP')
}
async function main(){
 let n=0
 for(const k of ['prommx-swap','prommx-2310-preview','prommx-2311-preview','prommx-2311a-preview',
    'prommx-2311b-preview','prommx-2311c-preview','prommx-2312-preview','prommx-2312a-preview']){
   try{await visit(k);n++}catch{console.log('NO_DOCUMENT',k)}
 }
 console.log('STATIC_NAVIGATION_ONLY',n,8,'FINANCIAL_FLOWS=0')
 if(n!==8)process.exitCode=1
}
main().catch(()=>{process.exitCode=1})
