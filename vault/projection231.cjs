'use strict'
const {valid}=require('./live-model.cjs')
const W=10n**18n, Q=10n**6n, abs=x=>x<0n?-x:x
function observation(view,chain,now=Date.now()){
 if(!chain||view?.chain!==chain||!valid(view.started,now))return {}
 const info=view.freshInfo&&valid(view.stamp,now)&&view.mark>0n
 const l1=view.freshL1&&valid(view.external?.time,now)&&view.lmark>0n
 const account=valid(view.accountTime,now)&&view.position!=null
 return {price:info?view.mark:l1?view.lmark:null,source:info?'Hyperliquid Info':l1?'HyperEVM L1Read':null,
  quality:info?view.quality:l1?'L1Read only':'Unavailable',time:info?view.stamp:l1?view.external.time:null,
  position:account?view.position:null,margin:account?view.free:null}
}
// Both quantities are display-only minimum-unit integers. Never build a second transfer.
function equivalent(amount,side,price){
 if(!price||price<=0n||amount<=0n||!['base','quote'].includes(side))return null
 return side==='base'?amount*price/(W*W/Q):amount*(W*W/Q)/price
}
function preview(pool,side,action,n,{price,position}){
 if(!pool||!['deposit','withdraw'].includes(action)||!['base','quote'].includes(side)||n<=0n)return null
 const delta=action==='deposit'?n:-n
 const after=k=>{
  const v=pool[k],d=side===k?delta:0n
  return {...v,reserves:v.reserves+d,available:v.available+d}
 }
 const base=after('base'),quote=after('quote')
 if([base,quote].some(v=>v.available<0n||v.reserves<0n||v.reserves>=2n**128n))return null
 return {base,quote,value:!base.reserves?quote.reserves:price>0n?quote.reserves+equivalent(base.reserves,'base',price):null,
  net:position==null?null:base.reserves+position,deviation:pool.target==null?null:base.reserves-pool.target}
}
function target(pool){
 if(pool?.target==null)return null
 const gap=pool.target-pool.base.reserves
 return gap>0n?gap:0n
}
function scenario({inventory,position,price,margin},change,hedge,add=0n,extra=0n){
 if(inventory==null||inventory+add<0n||![null,0,50,100].includes(hedge)||![-20,-10,-5,5,10,20].includes(change))return null
 const spot=inventory+add,perp=hedge===null?position:-(spot*BigInt(hedge)/100n)
 const net=perp==null?null:spot+perp
 return {spot,perp,net,margin:margin==null?null:margin+extra,gross:perp==null?null:spot+abs(perp),
  impact:net==null||!price?null:net*price*BigInt(change)/(100n*W)}
}
function utilization(used,cap,floor=false){
 if(used==null||cap==null)return null
 return {bps:cap>0n?used*10000n/cap:null,distance:floor?used-cap:cap-used}
}
module.exports={equivalent,preview,observation,target,scenario,utilization}
