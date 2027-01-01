'use strict'
// Exercise the shipping ledger against the existing signed Anvil fixture.
// These receipts represent isolated fixture economics only. The two local
// transports deliberately read the same chain and confer no live credit.
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const run=require('../local.cjs')
const E=require('../../../vault/node_modules/ethers')
const {project,conservation}=require('./economy-ledger.cjs')
const {economy}=require('./economy.cjs')
const {assess,burden}=require('./economy-margin.cjs')
const {audited}=require('./economy-panel.cjs')
async function main(dest){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pmx-local-economy-'))
 const records=[],positions=[]
 try{
  await run(99901,tmp,async({client,plan,execute,config,m})=>{
   const p=m.runner.provider,url=p._getConnection().url
   a.equal(new URL(url).origin,'http://127.0.0.1:18546')
   a.match(await p.send('web3_clientVersion',[]),/anvil/i)
   const peer=new E.JsonRpcProvider(url,99901,{staticNetwork:true,cacheTimeout:-1,pollingInterval:40})
   const assets=[config.base,config.usd].map(t=>new E.Contract(t,
     ['function balanceOf(address) view returns(uint256)'],p))
   const balances=()=>Promise.all(assets.map(t=>Promise.all([t.balanceOf(config.pool),t.balanceOf(config.executor)])))
   try{
    const archive=(origin,rpc)=>({origin,async read({pool,block,height}){
     const logs=await rpc.getLogs({address:pool,fromBlock:0,toBlock:height})
     a.equal((await rpc.getBlock(height)).hash,block)
     return logs.map(l=>({...l.toJSON(),removed:l.removed,index:l.index}))
    }})
    const api=()=>economy({config,abi:m.interface.fragments,lpArchives:[archive('localA',p),archive('localB',peer)],sources:[{origin:'localA',rpc:p},{origin:'localB',rpc:peer}],
     session:async()=>client.key,store:{getItem:()=>null},clock:()=>stamp,
     plan:async()=>{throw Error('No trading input during redemption')},
     readExecutor:async()=>{throw Error('Executor dependency during redemption')}})
    let stamp=Number((await client.snapshot()).now)*1000
    const panel=audited(api())
    a.equal(panel.readOnly,true)
    a.equal(typeof api().confirm,'undefined')
    const v=await panel.review('exit','0.001','')
    a.equal(v.action,'Read only');a.match(v.summary,/Proportional redemption checked/)
    await a.rejects(panel.confirm(),/Review only/)
    for(const kind of ['join','sell','buy','partial','full','seed']){
     const s=await client.snapshot()
     const next=['full','partial'].includes(kind)?await plan('exit',false,s.shares/(kind==='full'?1n:2n)):
      kind==='seed'?await plan('join',false,40000000000000000n,2680000n):
      kind==='join'?await plan('join',false,2000000000000000n,150000n):
      await plan('swap',kind==='buy',1000000000000000n)
     const ticket=await client.review(next),prior=await balances()
     a.equal(ticket.approvals.length,0)
     const preview=project(ticket,next)
     const receipt=await execute(next,ticket)
     const [after,now]=await Promise.all([client.snapshot(),balances()])
     const proof=conservation(ticket,next,after,prior,now)
     a.equal(proof.liveCredit,0)
     a.equal(proof.after.rev,receipt.revision)
     a.equal(proof.executorW,preview.executorW)
     stamp=Number(after.now)*1000
     const service=api(),display=audited(service)
     const view=await display.state()
     a.equal(view.block,after.block)
     a.match(view.balances,/Redeemable/)
     a.match(await display.activity(view.block),/no separate claim/)
     await a.rejects(display.activity(E.ZeroHash),/LP_ANCHOR/)
     const position=await service.lpStatement(view.block)
     a.equal(position.shares,after.shares)
     a.equal(position.redeemableWHYPE,after.x)
     a.equal(position.redeemableUSDC,after.y)
     a.equal(position.attributedFeeFloorUSDC,after.fee)
     a.equal(position.tradingEnabled,!['full','seed'].includes(kind))
     positions.push({kind,position})
     if(kind==='full')a.equal(after.supply+after.x+after.y,0n)
     const bad=structuredClone(now)
     bad[0][1]++
     a.throws(()=>conservation(ticket,next,after,prior,bad),/TOKEN_DELTA/)
     const economics=assess(ticket,next)
     // The panel fixture's two-unit charge is deliberately underfunded.
     // Accounting success must not become a fee-coverage assertion.
     const conversion=next.kind==='swap'?burden(ticket.message.buy,BigInt(ticket.message.executorFee),receipt.cost):null
     if(conversion)a.ok(conversion.contingentSurplus<0n)
     records.push({kind,economics,conversion,revision:receipt.revision,gas:receipt.gas,feeWei:receipt.cost,
      reserveWHYPEDelta:proof.dx,reserveUSDCDelta:proof.dy,lpDelta:proof.lp,
      executorWHYPE:proof.executorW,executorUSDC:proof.executorU,poolFeeUSDC:proof.poolFee})
    }
   }finally{peer.destroy()}
  },false,true)
  a.equal(records.length,6)
  const report={scope:'LOCAL_ANVIL_ONLY',sharedTestChain:true,submissionEnabled:false,liveCredit:0,records,positions}
  fs.writeFileSync(path.join(dest,'economy-transitions.json'),JSON.stringify(report,(_,x)=>typeof x==='bigint'?String(x):x,2)+'\n',{flag:'wx'})
  console.log('PMX_LP_2312A '+JSON.stringify(positions.map(({kind,position:p})=>[kind,String(p.shares),String(p.redeemableWHYPE),String(p.redeemableUSDC),String(p.attributedFeeFloorUSDC),p.tradingEnabled])))
  console.log('ECONOMY_LOCAL DEPOSITS=2 SELL=1 BUY=1 PARTIAL=1 FULL=1 PANEL_EXIT=1 LIVE_CREDIT=0')
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
if(require.main===module)main(process.argv[2]).catch(e=>{console.error(e.stack?.slice(0,600));process.exitCode=1})
