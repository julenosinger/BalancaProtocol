'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {view}=require('../../vault/finalized2312.cjs')
const next=()=>new Promise(resolve=>setImmediate(resolve))
const box=()=>({isConnected:true,links:[],querySelector(){return this.links[0]},append(x){this.links.push(x)}})
test('finalized entries survive repeated host repaints and overlapping scans',async()=>{
 const el=box(),link={},mount=()=>view(el,'99901/A/owner1/en',new Set(),()=>true)
 let reads=0
 const panel=mount()
 panel.retain('digest','hash',link)
 for(let i=0;i<30;i++){
  el.links=[]
  const again=mount()
  a.deepEqual(el.links,[link])
  again.refresh(async()=>++reads)
 }
 await next()
 a.equal(reads,1)
 el.links=[]
 mount()
 a.equal(el.links[0],link)
 el.links=[]
 view(el,'99901/A/owner1/en',new Set(['digest']),()=>true)
 a.equal(el.links.length,0)
})
test('never restore finality from a prior wallet or after a conflicting block',()=>{
 const el=box(),p=view(el,'first',new Set(),()=>true)
 const link={remove(){el.links=[]}}
 p.retain('id','hash',link)
 a.throws(()=>p.retain('id','other',link),/DISAGREEMENT/)
 a.equal(el.links.length,0)
 p.retain('id','hash',link)
 el.links=[]
 view(el,'second',new Set(),()=>true)
 p.retain('id','hash',link)
 a.equal(el.links.length,0)
})
