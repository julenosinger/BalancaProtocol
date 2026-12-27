'use strict'
// Separate build entry. Keep the observed 2.3.8 bundle reproducible while
// installing only the V5 execution and Activity hooks for 239.
const fs=require('node:fs'),path=require('node:path')
const {build}=require('esbuild')
function insert(source,marker,code){
 if(source.split(marker).length!==2)throw Error('Unexpected UI version: '+marker)
 return source.replace(marker,code+marker)
}
function integrate(source){
 source=insert(source," window.prommxSwapDiagnostics=flow.diagnostics",` const measurements=require('./intent-route239.cjs').history
 window.prommxSwapLatency=measurements.read
`)
 source=source.replace("note:flow.note","note:(name,ms)=>{flow.note(name,ms);if(name==='walletSnapshot')measurements.record({balances:ms})}")
 source=insert(source,"    if(from)warm()",`    const live=require('./intent-route239.cjs')
    if(from&&live.available(network.chain)){
     live.prepare(network.chain,from,input().buy,window.ethereum)
     return
    }
`)
 source=insert(source,"  if(tab==='eventsTab'&&box.childElementCount){",`  if(selection==='V5'&&tab==='eventsTab'){
   const requestRun=run,account=from,chain=network.chain
   require('./intent-route239.cjs').activity(box,network,from,pt,TxReview,
    ()=>requestRun===run&&account===from&&chain===network?.chain&&selection==='V5'&&tab==='eventsTab'&&!busy&&!updating,
    async row=>{if(requestRun!==run||account!==from||chain!==network?.chain||selection!=='V5'||tab!=='eventsTab')return;lastPoll=0;if(row?.id)funds.reset();await after();history()})
  }
`)
 return insert(source,"   const who=account||(quote",`   if(v5){
    const reviewStart=performance.now()
    if(auto)return
    if(require('./intent-route239.cjs').available(c.chain)){
     ensure(!log().pending()&&provider?.request&&navigator.locks&&account,'Wallet or pending operation')
     if(Depth.stale(context().view))await refreshDepth()
     ensure(valid(),'Selection changed.')
    }
    const view=context().view
    ensure(view?.chain===c.chain&&view.atomic,t('Waiting for verified market data.','Aguardando dados verificados do mercado.'))
    started=true
    await require('./intent-route239.cjs').route({
     reviewStart,chain:c.chain,view,latest:()=>context().view,order:input(),owner:account,provider,valid,ui:TxReview,pt,
     notify:message=>put(target,message),refresh:async row=>{if(!valid())return;lastPoll=0;invalidate();if(row?.id)funds.reset();else funds.edited();await after();history()}
    })
    return
   }
`)
}
// The existing 45 s warning concerns a possible broadcast. A pending
// SwapIntent signature cannot broadcast anything. Keep the request lock.
function review(source){
 const marker="    stage('Wallet timeout · submission uncertain."
 if(source.split(marker).length!==2)throw Error('Unexpected handoff version')
 return source.replace(marker,`    if(payload.method==='eth_signTypedData_v4'){
     stage(document.documentElement.lang==='pt-BR'?'Aguardando sua assinatura. Nenhuma transação enviada.':'Waiting for your signature. No transaction sent.')
     return
    }
`+marker)
}
async function compile(){
 await build({entryPoints:[path.join(__dirname,'forge-ui.cjs')],bundle:true,platform:'browser',format:'iife',
  target:'es2022',define:{PROMMX_PARALLEL2311:JSON.stringify(process.env.PROMMX_PARALLEL2311==='99901'),PROMMX_LIVE239:JSON.stringify(process.env.PROMMX_LIVE239==='99901')},minify:true,legalComments:'inline',outfile:path.join(__dirname,'forge-reader.js'),
  plugins:[{name:'settlement239',setup(app){
   const current=process.env.PROMMX_PARALLEL2311==='99901'
   const isolated=process.env.PROMMX_PARALLEL2311A==='99901'
   const operational=process.env.PROMMX_PARALLEL2311B==='99901'
   if(operational&&!isolated)throw Error('Missing isolated build')
   if(isolated&&(!current||process.env.PROMMX_LIVE239!=='99901'))throw Error('Missing 2311A build scope')
   if(current||process.env.PROMMX_PARALLEL2310==='99901'){
    app.onLoad({filter:/[/\\]live239[/\\]release\.json$/},args=>{
     const v=JSON.parse(fs.readFileSync(args.path,'utf8'))
     if(v.chain!==99901||v.origin!=='https://prommx-swap.julenosinger.workers.dev')throw Error('Unexpected release')
     return {contents:JSON.stringify({...v,origin:operational?'https://prommx-2311b-preview.julenosinger.workers.dev':isolated?'https://prommx-2311a-preview.julenosinger.workers.dev':current?'https://prommx-2311-preview.julenosinger.workers.dev':'https://prommx-2310-preview.julenosinger.workers.dev',gasCap:'1420000',gasPriceCap:'507000000'}),loader:'json'}
    })
   }
   app.onLoad({filter:/[/\\]forge-ui\.cjs$/},args=>({
    contents:insert(fs.readFileSync(args.path,'utf8'),"   const V=require('./market234.cjs')",
     "   require('./intent-route239.cjs').anticipate(c.chain)\\n".replace('\\n','\n')),loader:'js'
   }))
   app.onLoad({filter:/[/\\]liquidity-ui\.cjs$/},args=>({
    contents:integrate(fs.readFileSync(args.path,'utf8')),loader:'js'
   }))
  }}]})
}
if(require.main===module)compile().catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={compile,integrate,review}
