'use strict'
// Re-evaluate priority at the moment a request is allowed to start.
// A timer reserves neither a physical slot nor a position in the queue.
function enqueue(lane,max,spacing,run,low,refused,now=Date.now,later=setTimeout){
 const queue=lane.waiting
 if(lane.until>now()||queue.length>=(low?60:64))return Promise.reject(refused())
 return new Promise((resolve,reject)=>{
  const i=queue.findIndex(x=>x.low)
  queue.splice(low||i<0?queue.length:i,0,{run,low,resolve,reject})
  function pump(){
   while(queue.length&&lane.active<max){
    const at=now()
    if(lane.until>at){
     for(const job of queue.splice(0))job.reject(refused())
     return
    }
    if(lane.next>at){
     if(!lane.alarm){
      lane.alarm=true
      later(()=>{lane.alarm=false;pump()},lane.next-at)
     }
     return
    }
    if(queue[0].low&&max>1&&(lane.logs||0)>=max-1)return
    const job=queue.shift()
    lane.active++
    if(job.low)lane.logs=(lane.logs||0)+1
    lane.next=at+spacing
    start(job)
   }
  }
  async function start(job){
   try{job.resolve(await job.run())}
   catch(e){job.reject(e)}
   finally{
    lane.active--
    if(job.low)lane.logs--
    pump()
   }
  }
  pump()
 })
}
module.exports={enqueue}
