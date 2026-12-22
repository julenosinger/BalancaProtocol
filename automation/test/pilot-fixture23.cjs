'use strict'
// Test-only market inputs. Never bundled or accepted by a production signer's ownRead.
const E=require('../../vault/node_modules/ethers'),Q=require('../v5/quorum23.cjs')
function sample(p,now,first){
 const t=now-1000,main=p.chain===99901,index=main?159:135,user=p.roles.account
 const height=first?70:72
 return {t:{key:p.network,chain:p.chain,index,coin:'HYPE',started:t,account:{user,time:t,position:'0',free:'0'},
  orders:{user,at:t,all:0},context:{index,received:t,mark:65n*10n**18n,oracle:65n*10n**18n,szDecimals:2,funding:0n},
  external:{account:user,height:E.toQuantity(height),time:t,hash:E.id('fixture'+height),index,chain:main?999:998,
   position:'0',free:'0',mark:65n*10n**18n,oracle:65n*10n**18n},
  book:{time:t,bids:[{price:64999n*10n**15n,size:10n**18n}],asks:[{price:65001n*10n**15n,size:10n**18n}]}},
  c:{key:p.network,end:t,count:6,rmsBps:'1'}}
}
function rig(p,people,state,clock=Date.now){
 const saved=new Set(),services={},inputs={},ctl={},grant=E.id('local grant')
 for(const role of Q.roles){
  ctl[role]={role,signer:p.roles[role],chain:p.chain,planHash:p.planHash,amm:p.amm,purpose:'PAUSED_PILOT_V1',
   operator:E.ZeroAddress,count:1,authorized:true,dryRun:false,financial:false,stop:false,breaker:false,finalizedGenesis:true,
   begin:clock()-1000,end:clock()+60000,grant}
  const input=inputs[role]={plan:p,role,clock,control:async()=>ctl[role],wallet:people[role],
   ownRead:async()=>sample(p,clock(),role==='witness'),readState:async()=>state,
   canonical:async b=>b.hash===state.block.hash,
   reserve:async k=>{if(saved.has(k))return false;saved.add(k);return true}}
  services[role]=Q.signer(input)
 }
 return {args:{plan:p,grant,services,readState:async()=>state,clock},inputs,ctl,saved}
}
function empty(p,now,anchor){
 return {...p.roles,chain:p.chain,marketId:p.genesis.marketId,amm:p.amm,mandate:p.mandate,proofs:p.proofs,
  operator:E.ZeroAddress,status:'PAUSED_GENESIS',trader:p.roles.treasury,paused:true,nonce:0,sequence:1,revision:5,
  roleEpoch:1,epoch:1,stop:false,breaker:false,active:E.ZeroHash,pending:0,firstEvidence:E.ZeroHash,pilotDigest:E.ZeroHash,
  economicExposure:0,position:0,lastObservation:0,expiry:0,maxOrder:0,market:{depth:0,time:0},consumed:0,referenceTime:0,maxSize:p.limits.maxSize,
  block:{number:'0x29',hash:E.id('local block'),parentHash:anchor,timestamp:E.toQuantity(Math.floor(now/1000))}}
}
module.exports={rig,empty,sample}
