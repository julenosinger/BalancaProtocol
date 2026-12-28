'use strict'
// Reproduce the public UI from the protected checkout plus an integrity-checked delta.
// Only compiled public JavaScript is processed here. No deployment credentials.
const fs=require('node:fs'),crypto=require('node:crypto'),z=require('node:zlib')
const [oldFile,nextFile,wrapper]=process.argv.slice(2)
const read=f=>fs.readFileSync(f,'utf8')
const sha=s=>crypto.createHash('sha256').update(s).digest('hex')
const a=read(oldFile),b=read(nextFile)
if(sha(a)!=='ee254205af4dfecb544cb44032ed1f1fe5d732cdcd7492bab2eb60d6828cde11')throw Error('Protected source mismatch')
if(b.includes('prommx-2311c-preview')||b.includes('prommx-2311b-preview')||b.includes('prommx-2312-preview')||!b.includes('https://prommx-2312a-preview.julenosinger.workers.dev')||!b.includes('RPC_DIVERGENCE'))throw Error('Incorrect release')
const table=new Map(),ops=[]
for(let i=0;i+40<=a.length;i+=16){
 const key=a.slice(i,i+40)
 if(!table.has(key))table.set(key,i)
}
let p=0
for(let j=0;j+40<=b.length;){
 const i=table.get(b.slice(j,j+40))
 if(i===undefined){j++;continue}
 let back=0
 while(j>p+back&&i>back&&a[i-back-1]===b[j-back-1])back++
 if(j-back>p)ops.push(b.slice(p,j-back))
 let n=40
 while(j+n<b.length&&i+n<a.length&&b[j+n]===a[i+n])n++
 ops.push([i-back,i+n])
 j+=n;p=j
}
if(p<b.length)ops.push(b.slice(p))
const encoded=z.gzipSync(Buffer.from(JSON.stringify(ops)),{level:9}).toString('base64')
const decoded=JSON.parse(z.gunzipSync(Buffer.from(encoded,'base64'))).map(x=>typeof x==='string'?x:a.slice(...x)).join('')
if(decoded!==b)throw Error('Delta mismatch')
console.log('BUILD2312',sha(a),sha(b),sha(read(wrapper)),b.length,encoded.length)
for(let i=0;i<encoded.length;i+=1400)console.log('ASSET2312',i,encoded.slice(i,i+1400))
