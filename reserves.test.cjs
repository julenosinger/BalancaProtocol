const test=require('node:test'),assert=require('node:assert/strict')
const {summary,record}=require('./execution/reserves')
const E=require('./execution/orders'),J=require('./execution/journal'),S=require('./execution/reconciliation')
const q=10n**18n,u=1000000n
const cash={Arc:10n*u,Elysium:5n*u,HyperEVM:0n,Gateway:0n,HyperCore:0n}
const sample={held:2n*q,locked:q,price:20n*q,position:-q,equity:5n*q,used:3n*q,transit:0n,reserved:2n*u,cash}
test('no duplicate reserves, margin or transit during routing',()=>{
 const initial=summary(sample)
 assert.equal(initial.total,60n*q)
 assert.equal(initial.available,13n*u)
 assert.equal(initial.free,2n*q)
 assert.equal(initial.coverage,50n*q)
 assert.equal(summary({...sample,cash:{...cash,Arc:4n*u},transit:6n*u}).total,initial.total)
 assert.equal(summary({...sample,cash:{...cash,Arc:4n*u,Gateway:6n*u}}).total,initial.total)
 assert.throws(()=>summary({...sample,reserved:6n*u}))
})
test('cycle deduplication rejects conflicting references',()=>{
 const e={id:'a',kind:'swap',ref:'a'}
 assert.equal(record([e],e).length,1)
 assert.throws(()=>record([e],{...e,ref:'b'}))
})
test('resume a partial IOC without reissuing it, reject cross-scope state and overfill',()=>{
 const e=E.local(()=>1),p=e.prepare({order:-2n*q,mode:'simulation',canExecute:false,lot:q,until:100,price:q,limit:q,fillPrice:q,position:0n,delta:3n*q},'demo')
 e.submit(p.id,'demo',q,true)
 const r=e.update(p.id,'demo',{id:'a',qty:q,price:q,fee:0n})
 const next=E.local()
 assert.throws(()=>next.restore(r,'mainnet'))
 assert.throws(()=>next.restore({...r,filled:0n},'demo'))
 assert.equal(next.restore(r,'demo').actualResidual,2n*q)
 assert.throws(()=>next.submit(p.id,'demo',q,true))
 assert.throws(()=>next.update(p.id,'demo',{id:'b',qty:2n*q,price:q,fee:0n}))
 assert.equal(next.update(p.id,'demo',{status:'Cancelled'}).cancelled,q)
})
test('cloud reservation failure stops authorization before the wallet call',async()=>{
 const db=new Map(),storage={get length(){return db.size},getItem:k=>db.get(k)||null,setItem:(k,v)=>db.set(k,v),key:i=>[...db.keys()][i]}
 const j=J.create(storage,{request:(n,o,fn)=>fn(true)},async()=>{throw Error('offline')})
 const owner='0x'+'12'.repeat(20)
 const r=j.prepare({owner,recipient:owner,key:'arc-testnet',amount:1n,stage:'deposit',time:Date.now()})
 let calls=0
 await assert.rejects(j.submit(r,()=>calls++),/offline/)
 assert.equal(calls,0)
 assert.equal(j.list(r.key,owner)[0].state,'Recovery required')
})
test('no amount-based association in transaction recovery',async t=>{
 const C=require('./multi/registry')
 t.mock.method(C,'block',async()=>({height:2}))
 t.mock.method(C,'asset',async()=>1n)
 const owner='0x'+'12'.repeat(20)
 await assert.rejects(S.reconcile({owner,recipient:owner,key:'arc-testnet',env:'testnet',amount:'1'},null,'',S.word(1)),/Original submission hash/)
})
