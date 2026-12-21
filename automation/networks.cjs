'use strict'
// The same public endpoints as the wallet selector. No signer or contract
// default is inferred from a wallet, URL or chain supplied by a caller.
const {config}=require('../balances/common.js')
const {check,pins,nominated,postRotation}=require('./config.cjs')
const profiles=Object.freeze(Object.fromEntries(Object.entries(config).map(([env,c])=>{
 const test=env==='testnet'
 const network=Object.freeze({chain:c.chain,env,family:'Elysium',rpcURL:c.elysium,infoURL:c.core})
 const hyper=Object.freeze({family:'HyperEVM',chain:c.hyperChain,rpcURL:c.hyper})
 return [env,Object.freeze({network,hyper,index:test?135:159,
  alchemy:test?'https://elysium-testnet.g.alchemy.com':'https://elysium-mainnet.g.alchemy.com',
  namespace:'balanca/v4/'+env+'/'+c.chain,deployment:test?pins:postRotation.chain===c.chain?postRotation:null})]
})))
function profile(p){
 const x=Object.values(profiles).find(x=>x.network.chain===p.chain)
 check(x&&x.hyper.chain===p.hyper,'WRONG_CHAIN')
 if(p.chain!==pins.chain){
  for(const name of ['amm','mandate','base','usd','account','market','witness','reconciler','guardian','treasury','operator','reporter','verifier','recoveryAdmin']){
   check(typeof p[name]==='string'&&![...Object.values(pins),nominated].some(v=>typeof v==='string'&&v.toLowerCase()===p[name].toLowerCase()),'CROSS_ENVIRONMENT')
  }
 }
 return x
}
module.exports={profiles,profile}
