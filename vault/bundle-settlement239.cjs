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
 source=insert(source,"  if(tab==='eventsTab'&&box.childElementCount){",`  if(selection==='V5'&&tab==='eventsTab')
   require('./intent-route239.cjs').activity(box,network,from,pt)
`)
 return insert(source,"   const who=account||(quote",`   if(v5){
    if(auto)return
    const view=context().view
    ensure(view?.chain===c.chain&&view.atomic,t('Waiting for verified market data.','Aguardando dados verificados do mercado.'))
    started=true
    await require('./intent-route239.cjs').route({
     chain:c.chain,view,order:input(),owner:account,provider,valid,ui:TxReview,pt,
     notify:message=>put(target,message),refresh:async()=>{lastPoll=0;invalidate();funds.edited();await after();history()}
    })
    return
   }
`)
}
async function compile(){
 await build({entryPoints:[path.join(__dirname,'forge-ui.cjs')],bundle:true,platform:'browser',format:'iife',
  target:'es2022',minify:true,legalComments:'inline',outfile:path.join(__dirname,'forge-reader.js'),
  plugins:[{name:'settlement239',setup(app){
   app.onLoad({filter:/[/\\]liquidity-ui\.cjs$/},args=>({
    contents:integrate(fs.readFileSync(args.path,'utf8')),loader:'js'
   }))
  }}]})
}
if(require.main===module)compile().catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={compile,integrate}
