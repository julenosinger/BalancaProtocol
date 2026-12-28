'use strict'
// Per visible container only. A row can enter this view only after its
// two-source receipt, canonical block, owner, fee and transfers were verified.
const current=new WeakMap()
function view(box,scope,local,valid){
 let frame=current.get(box)
 if(!frame||frame.scope!==scope){
  frame={scope,rows:new Map(),flight:null,until:0}
  current.set(box,frame)
 }
 frame.local=local
 const live=()=>current.get(box)===frame&&valid()&&box.isConnected
 function show({id,hash,node}){
  if(!live()||frame.local.has(id)||box.querySelector('a[href$="'+hash+'"]'))return
  box.append(node)
  box.hidden=false
 }
 // The host synchronously clears its list on every application update.
 // Reattach the verified nodes before the browser can paint an empty list.
 for(const row of frame.rows.values())show(row)
 return {
  live,
  retain(id,hash,node){
   if(!live())return
   const old=frame.rows.get(id)
   if(old&&old.hash!==hash){old.node.remove();frame.rows.delete(id);throw Error('DISAGREEMENT')}
   if(!old){
    if(frame.rows.size>=50){
     const first=frame.rows.keys().next().value
     frame.rows.get(first).node.remove()
     frame.rows.delete(first)
    }
    frame.rows.set(id,{id,hash,node})
   }
   show(frame.rows.get(id))
  },
  drop(id){
   frame.rows.get(id)?.node.remove()
   frame.rows.delete(id)
  },
  refresh(scan){
   if(!live()||frame.flight||Date.now()<frame.until)return
   const job=Promise.resolve().then(scan)
   frame.flight=job
   job.then(()=>{frame.until=Date.now()+5000},()=>{frame.until=Date.now()+2500})
    .finally(()=>{if(frame.flight===job)frame.flight=null})
  }
 }
}
module.exports={view}
