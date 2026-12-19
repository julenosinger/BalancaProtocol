// Rebuild with node vault/bundle-reader.cjs. No signer, private RPC URL or executable input.
const {verify,inspect,prepare}=require('./manifest.cjs')
const pin=require('./forge-build.json')
const $=id=>document.getElementById(id)
const panel=$('forgePanel'),status=$('forgeStatus'),view=$('forgeView')
let epoch=0
function reset(){
 epoch++;view.textContent='';status.textContent='Select a deployment manifest for this network.'
 $('forgeManifest').value=''
}
window.addEventListener('balanca-network',reset)
$('forgeManifest').onchange=()=>{epoch++;view.textContent='';status.textContent='Verify against the selected RPC before use.'}
async function refresh(swap){
 const current=++epoch,key=$('netSelect').value
 view.textContent='';status.textContent='Checking canonical receipts and runtime…'
 try{
  const file=$('forgeManifest').files[0]
  if(!file||file.size>1024*1024)throw Error('Choose a manifest up to 1 MiB')
  const c=ChainRegistry.get(key),call=ChainRegistry.rpc(c),block=await ChainRegistry.block(c,call)
  const known=await verify(JSON.parse(await file.text()),c,call,pin,block)
  const summary=await inspect(known,block,call)
  if(swap)summary.unsigned=await prepare(known,block,$('forgeDirection').value==='buy',$('forgeSize').value,$('forgeTrader').value)
  if((await call('eth_getBlockByNumber',[block.tag,false])).hash!==block.hash)throw Error('Reorg. Refresh observations.')
  if(swap&&Date.now()-block.time>15000)throw Error('Expired quote. Refresh.')
  if(current!==epoch||key!==$('netSelect').value)return
  view.textContent=JSON.stringify(summary,(_,v)=>typeof v==='bigint'?v.toString():v,2)
  status.textContent=c.family+' '+c.name+' · verified at block '+block.height+' · '+new Date(block.time).toISOString()+' · snapshot only'
 }catch(e){if(current===epoch)status.textContent='Not verified · '+e.message}
}
$('forgeVerify').onclick=()=>refresh(false)
$('forgeQuote').onclick=()=>refresh(true)
panel.hidden=false
