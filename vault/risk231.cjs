'use strict'
const {display}=require('./dashboard.cjs')
const {parseUnits}=require('ethers')
const {scenario,utilization,observation}=require('./projection231.cjs')
const {valid}=require('./live-model.cjs')
const $=id=>document.getElementById(id),abs=v=>v<0n?-v:v
const unit=(x,label='HYPE',dp=18)=>x==null?'—':display(x,dp,8)+' '+label
const cash=x=>unit(x,'USDC',6)
const num=x=>x==null?null:BigInt(x)
const when=t=>Number.isSafeInteger(t)?new Date(t).toISOString().slice(11,19)+' UTC':'Unavailable'
const put=(id,text)=>$(id).textContent=text
// Keep the precision near zero and the 1% guard. This is display-only.
function priceGap(mark,oracle){
 if(!(mark>0n&&oracle>0n))return '—'
 const delta=abs(mark-oracle)
 if(!delta)return '0%'
 const micros=delta*100000000n/oracle
 if(!micros)return '<0.000001%'
 if(micros===1000000n&&delta*100n>oracle)return '>1%'
 return display(micros,6,micros<2000000n?6:2)+'%'
}
function child(el,tag,text){
 const item=document.createElement(tag)
 item.textContent=text??''
 el.append(item)
 return item
}
function fill(id,rows){
 const host=$(id)
 host.replaceChildren()
 for(const [title,value] of Object.entries(rows)){
  const cell=child(host,'div')
  child(cell,host.tagName==='DL'?'dt':'small',title)
  child(cell,host.tagName==='DL'?'dd':'strong',value??'—')
 }
}
function scenarioPanel(values){
 try{
  const signed=(id,d)=>{
   const v=$(id).value.trim().replace(',','.')||'0'
   if(!/^[+-]?\d{1,32}(\.\d+)?$/.test(v)||(v.split('.')[1]?.length||0)>d)throw Error()
   return parseUnits(v.replace(/^\+/,''),d)
  }
  const h=$('hedgeScenario').value
  const z=scenario(values,+$('priceShock').value,h==='actual'?null:+h,signed('spotDelta',18),signed('marginDelta',6))
  if(!z)return put('scenarioOutput',values.inventory==null?'Verified inventory required.':'Spot inventory cannot be negative.')
  fill('scenarioOutput',{'Projected spot':unit(z.spot,'WHYPE'),'Projected perpetual':unit(z.perp),'Net exposure':unit(z.net),
   'Estimated P&L':unit(z.impact,'USD'),'Margin after change':cash(z.margin),
   'Margin vs minimum':z.margin==null||values.floor==null?'—':cash(z.margin-values.floor)})
 }catch{put('scenarioOutput','Check signed quantities. Use up to 18 WHYPE or 6 USDC decimal places.')}
}
function limits(g,inventory,position,margin,residual,skew){
 const host=$('limitUsage');host.replaceChildren()
 function add(label,key,amount,floor=false,usd=false){
  const ceiling=num(g?.[key]),result=utilization(amount,ceiling,floor)
  const cell=child(host,'div'),line=child(cell,'div')
  line.className='row'
  child(line,'span',label);child(line,'b',usd?cash(ceiling):unit(ceiling,'WHYPE'))
  const track=child(cell,'div');track.className='track'
  const bar=child(track,'span')
  const pct=result?.bps
  if(pct!=null)bar.style.width=Math.min(100,Number(pct)/100)+'%'
  else bar.style.width='0'
  if(result?.distance<0n)bar.style.color='var(--red)'
  child(cell,'small',result?((pct==null?'':display(pct,2)+'% '+(floor?'coverage':'used')+' · ')+
   (usd?cash(abs(result.distance)):unit(abs(result.distance)))+(result.distance<0n?' outside limit':floor?' above floor':' left')):
   key==='maxSize'?'Per trade · before depth and risk checks':'Utilization unavailable')
 }
 add('Maximum swap','maxSize',null)
 add('Minimum inventory','minInventory',inventory,true)
 add('Maximum inventory','maxInventory',inventory)
 add('Gross exposure · spot','maxGrossExposure',inventory)
 add('Position cap','maxPosition',position==null?null:abs(position))
 add('Maximum residual','maxResidual',residual==null?null:abs(residual))
 add('Daily trading volume','dailyVolumeLimit',num(g?.dailyVolume))
 add('Daily hedge volume','dailyLimit',num(g?.dailyUsed))
 add('Minimum margin','minMargin',margin,true,true)
 add('Inventory skew','maxSkew',skew==null?null:abs(skew))
 const row=child(host,'div')
 child(row,'span','Slippage limit · V4')
 child(row,'b',g?'0% · exact quote':'—')
 child(row,'small','A worse fill reverts.')
}
function bars(rows){
 const host=$('riskBarsLive');host.replaceChildren()
 const max=Object.values(rows).reduce((m,x)=>x!=null&&abs(x)>m?abs(x):m,1n)
 for(const [name,value] of Object.entries(rows)){
  const row=child(host,'div');row.className='row'
  child(row,'span',name);child(row,'b',unit(value))
  const track=child(host,'div');track.className='track'
  const bar=child(track,'span'),size=value==null?0:Number(abs(value)*5000n/max)/100
  bar.style.width=size+'%';bar.style.marginLeft=(value<0n?50-size:50)+'%'
  if(value<0n)bar.style.color='var(--lilac)'
 }
}
function mount(){
 let chain,values,probe,at=0,signers='Unverified',timer
 for(const id of ['priceShock','hedgeScenario','spotDelta','marginDelta'])$(id).oninput=()=>scenarioPanel(values)
 function stop(){
  clearTimeout(timer);probe?.abort();probe=null;at=0;signers='Unverified'
 }
 function readRoles(c){
  if(location.protocol==='file:'||!['testnet','mainnet'].includes(c.key)||Date.now()-at<90000)return
  at=Date.now()
  probe=new AbortController()
  const {signal}=probe
  fetch('/api/v5/pilot'+(c.key==='mainnet'?'?network=mainnet':''),{credentials:'omit',signal:AbortSignal.any([signal,AbortSignal.timeout(18000)])}).then(r=>r.json()).then(data=>{
   if(signal.aborted||data.chain!==c.chain||data.scope!=='DIAGNOSTIC_ONLY')return
   const list=['reporter','verifier','witness','reconciler'].map(role=>{
    const entry=data.observations.find(o=>o.chain===c.chain&&o.role===role&&o.maySign===false&&o.writes===0)
    return role+' '+(entry?.identity==='MATCH'?'matched':['MISSING','NOT_CONFIGURED'].includes(entry?.identity)?'missing':'unverified')
   })
   signers=data.blocked?.includes('RELEASE_REQUIRED')?'Mainnet release not registered':list.join(' · ')+(data.quorumBinding===false?' · proof service disabled':
    data.quorum?.ready?(data.quorum.marketPolicy?.continuous?
     (data.quorum.marketPolicy.enabled?' · public swap proofs online':' · public proof service stopped'):data.quorum.active?' · scoped permit at last check':' · awaiting Treasury permit'):' · check proof service')
   put('pilotRoles',signers)
  }).catch(()=>{if(!signal.aborted)put('pilotRoles','Diagnostic unavailable')})
 }
 return function render(tab,view,verified,reading){
  clearTimeout(timer)
  const key=$('netSelect').value
  if(tab!=='riskTab'||!key||key==='simulation'){stop();return}
  const c=ChainRegistry.get(key)
  if(chain!==c.chain){
   stop();chain=c.chain
   $('priceShock').value='-10';$('hedgeScenario').value='actual';$('spotDelta').value=$('marginDelta').value=''
  }
  const v=verified?.c===c&&verified.dp===18&&verified.summary?.base?.token===c.wrapped?verified:null
  const x=!verified&&view?.key===key&&view.chain===chain?view:null
  const m=x?.market||v&&{...v.summary,stamp:v.block.time,height:v.block.height,target:v.summary.rolesAndLimits.target,
   state:{...v.summary.rolesAndLimits,...Object.fromEntries(Object.entries(v.limits).map(([k,n])=>[k,parseUnits(n,v.dp)])),
    ...v.guard,...v.reported,operator:v.summary.mandate?.operator,positionFresh:v.guard.marginFresh,
    firstAt:v.guard.first?.observedAt,referenceTime:v.priceUntil/1000-30}}
  const g=m?.state,now=Date.now(),obs=observation(x,chain,now),controls=x?.controls
  if(v?.core?.coin==='HYPE'&&valid(v.core.observedAt,now))Object.assign(obs,{price:v.core.mark,position:v.core.position,margin:v.core.margin/10n**12n,time:v.core.observedAt})
  const spot=m?.base.reserves??null,pos=obs.position??null,free=obs.margin??null,target=m?.target??null
  const skew=spot==null||target==null?null:spot-target,net=spot==null||pos==null?null:spot+pos
  const min=num(g?.minMargin),ratio=pos!=null&&spot?display((pos<0n?-pos:0n)*10000n/spot,2)+'%':spot===0n?'N/A':'—'
  const stale=!m||now-m.stamp>=30000
  const until=Math.min(Number(g?.marginAt),Number(g?.positionAt))*1000+Number(g?.maxAge)*1000
  const reconciled=!stale&&g?.marginFresh&&g.positionFresh&&until>=now
  const ref=g?.referenceTime==null?'Unverified':!Number(g.referenceTime)?'Not published':
   now>Number(g.referenceTime)*1000+30000?'Expired':'Reference within 30 s'
  const blocked=controls?.emergency!==false||controls?.breaker!=='CLOSED'||m?.paused||g?.riskBreach||!reconciled||x?.quality!=='Within 1% at read'||!x?.matched||
   free==null||min==null||free<min||!obs.price||ref!=='Reference within 30 s'
  put('riskFlag',!m?'No verified pool':stale?'Historical snapshot':blocked?'Risk increase blocked':'Contract review required')
  put('riskAsOf',c.family+' '+c.name+' · '+c.chain+(m?' · #'+m.height+' · '+when(m.stamp)+' · '+(m.paused?'Paused':'Open at snapshot'):' · '+(reading||'Market data only')))
  fill('riskStats',{'Gross exposure':unit(net==null?null:spot+abs(pos)),'Net exposure':unit(net),'Spot inventory':unit(spot,'WHYPE'),
   'Hedge position':unit(pos),'Hedge ratio':ratio,'Residual exposure':unit(net),'Available margin':cash(free),'Minimum margin':cash(min)})
  bars({'Spot inventory':spot,'Perpetual position':pos,'Net exposure':net,'Target inventory':target,'Deviation from target':skew})
  const protectedSize=pos==null||spot==null?null:pos>=0n?0n:-pos>spot?spot:-pos
  fill('hedgeLive',{'Protection':reconciled&&x?.matched?'Reconciled':'Unconfirmed','Unhedged spot':unit(protectedSize==null?null:spot-protectedSize),
   'Observed perpetual':unit(pos),'Mandate · last recorded':unit(num(g?.position)),
   'Neutral hedge target':spot==null?'—':unit(-spot)+' · theoretical',
   'Strategy action':!x?.market?.state?'Verify risk data':require('../automation/operational19.cjs').assess(x).hedge.length?'Hold · review constraints':net===0n?'Flat':'Review hedge',
   'Adjustment to neutral':net==null?'—':net===0n?'Flat':unit(-net)+' · theoretical',
   'Open HYPE orders':x?.orders?.hype,'Pending · excluded':unit(num(g?.pending)),
   'Funding rate':x?.funding==null?'—':display(x.funding*100n,18,7)+'%',
   'Reconciliation':!g?'Unverified':reconciled?'Current':Number(g.firstAt)?'Witness pending':Number(g.positionAt)?'Expired':'Invalidated',
   ...(x?.atomic?{'ArbSys parent':x.arb?.parent?'Verified at #'+x.arb.height:'Unconfirmed'}:{}),
   'Operator':g?.operator==null?'—':BigInt(g.operator)===0n?'Revoked':'Configured'})
  limits(g,spot,pos,free,net,skew)
  const refRisk=require('../automation/v5/readiness233.cjs').stress(chain,x?.reference,x?.freshInfo?x.mark:null,stale?null:net,now)
  const stress=refRisk?{
   'CoinGecko · HYPE/USD':unit(refRisk.px,'USD')+' · '+when(x.reference.at),
   'Independent market check':refRisk.diff==null?'Awaiting live mark':refRisk.diff?'Investigate gap before rebalancing':'Within 1% of mark',
   '24h move / stress scenario':display(BigInt(x.reference.changeBps),2)+'% / '+display(BigInt(refRisk.shock),2)+'% adverse',
   'Scenario loss · estimate':refRisk.loss==null?'Awaiting verified exposure':cash(refRisk.loss)
  }:{}
  fill('qualityLive',{'Hyperliquid mark':unit(x?.mark??obs.price,'USD'),'Oracle price':unit(x?.oracle??v?.core?.oracle,'USD'),
   'Mark / oracle gap':priceGap(x?.mark??v?.core?.mark,x?.oracle??v?.core?.oracle),'Info sample':when(x?.stamp??obs.time),
   'HyperEVM L1Read':x?.freshL1?unit(x.lmark,'USD'):'Stale or unavailable',
   'Cross-check':!x?.freshL1||!x.freshInfo||x.sourceGap==null?'Unconfirmed':x.sourceGap?'Divergent':'Within 1%',
   ...stress,'Price quality':x?.quality||'Unverified','On-chain reference':ref,'RPC status':x?.error||reading||(m?stale?'Stale':m.provider||'Verified block':x?'No verified pool':'Unavailable')})
  fill('riskWarnings',{'Emergency Stop':controls?controls.emergency?'Active':'Off':'Unverified','RPC breaker':controls?.breaker,
   'Price divergence':x?.gap==null?'—':x.quality,'Margin':free==null||min==null?'Unverified':free<min?'Below minimum':'Above or at floor',
   'Mandate limits':g?.riskBreach==null?'—':g.riskBreach?'Review required':'Within limits at read',
   'Position & margin':reconciled?'Current':'Reconciliation required',
   'Automation':!controls?'Unverified':controls.enabled?'Enabled':controls.dryRun?'Disabled · dry run':'Disabled',
   'V5 signer diagnostics':signers})
  $('riskWarnings').lastChild.lastChild.id='pilotRoles'
  readRoles(c)
  values={inventory:spot,margin:free,position:pos,floor:min,price:obs.price}
  scenarioPanel(values)
  const expires=[m?.stamp+30000,until+1,Number(g?.referenceTime)*1000+30001,obs.time+15000,x?.accountTime+15000].filter(t=>t>now)
  if(refRisk)expires.push(x.reference.at+120000)
  if(expires.length)timer=setTimeout(()=>render(tab,view,verified,reading),Math.min(...expires)-now+1)
 }
}
module.exports={mount,priceGap}
