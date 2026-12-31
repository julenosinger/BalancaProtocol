'use strict'
const {test}=require('node:test')
const a=require('node:assert/strict')
const E=require('../../../vault/node_modules/ethers')
const {frameViews,unpack,allowed,decode,queries}=require('./frame-views.cjs')
const {source,scheduled02}=require('./readers-price.cjs')
const h={number:'0x23',timestamp:'0xf0'}
const word=n=>E.toBeHex(n,32)
const expected=[53,12,250,0,14,267].map(word)
const encode=(n,x)=>E.AbiCoder.defaultAbiCoder().encode(['uint256','bytes[]'],[n,x])
test('canonical frame requires exact header, six typed results and network',()=>{
 const complete=expected.concat(word(240),word(99901))
 a.deepEqual(unpack(encode(35,complete),h),expected)
 let seen
 a.deepEqual(unpack(encode(34,complete),h,n=>{seen=n}),expected)
 a.equal(seen,34n)
 for(const bad of [encode(35,complete)+'00',encode(0,complete),encode(35,complete.slice(1)),
  ...[[0,'0xab'],[3,word(2)],[4,word(1n<<128n)],[6,word(241)],[7,word(99801)]].map(([i,x])=>encode(35,complete.with(i,x)))])
  a.throws(()=>unpack(bad,h))
 a.throws(()=>decode('0x6001',encode(35,complete),h),/FRAME_BATCH/)
})
test('only the fixed readers share a request and bad bytecode rejects all six answers',async()=>{
 const list=[]
 const v=frameViews(async(method,params)=>{list.push({method,params});return '0x00'},h)
 await a.rejects(v.get('0xffffffff'),/FRAME_BATCH/)
 a.equal(list.length,0)
 const values=await Promise.allSettled(queries.map(s=>v.get(s)))
 a.ok(values.every(x=>x.status==='rejected'))
 a.equal(list.length,2)
 a.ok(list.every(allowed))
 a.equal(allowed({method:'eth_call',params:[{...list[1].params[0],data:'0x00'},h.number]}),false)
 a.equal(allowed({...list[1],params:[list[1].params[0],'latest']}),false)
 a.equal(v.complete(),false)
 await a.rejects(v.get(queries[0]),/FRAME_BATCH/)
})
test('02 still checks tagged, pending and latest nonce, gas, and final anchor in order',()=>{
 const s=scheduled02(source())
 const ks=['nonce(h)',"nonce('pending')","nonce('latest')","r.send('eth_gasPrice'","const z=await r.getBlock(block.number)"]
 let prev=-1
 for(const k of ks){const i=s.indexOf(k);a.ok(i>prev,k);prev=i}
 a.ok(s.includes('===pending&&pending===balance.nonce'))
})
