// Isolated model snapshots. Nothing here reads a wallet, submits orders or modifies the simulator.
const Strategy=(()=>{
 const $=id=>document.getElementById(id)
 const text=(id,value)=>$(id).textContent=value
 const amount=n=>n.toFixed(2)
 const signed=n=>(n>0?'+':'')+usd(n)
 let scenario='Thin liquidity',period=180,run,pools,preview,hedges
 const color=['var(--green)','var(--lilac)']
 function paths(svg,series,mini=false){
   const w=svg.clientWidth,h=svg.clientHeight
   if(!w||!h)return
   const left=mini?0:55,right=mini?w:w-20,top=mini?2:20,bottom=mini?h-2:h-30
   const lo=Math.min(...series.flat()),hi=Math.max(...series.flat()),span=hi-lo||1
   const x=i=>left+(right-left)*i/(series[0].length-1)
   const y=v=>bottom-(bottom-top)*(v-lo)/span
   const grad='fade'+svg.id
   let html='<defs><linearGradient id="'+grad+'" x2="0" y2="1"><stop stop-color="var(--green)" stop-opacity=".22"/><stop offset="1" stop-color="var(--green)" stop-opacity=".01"/></linearGradient></defs>'
   if(!mini){
     for(let i=0;i<=4;i++){
       const v=lo+span*i/4
       html+='<path stroke="var(--line)" stroke-dasharray="4 4" d="M'+left+' '+y(v)+'H'+right+'"/><text x="0" y="'+(y(v)+4)+'">$'+Math.round(v)+'</text>'
       const t=Math.round(run.time-period+i*period/4)
       html+='<text x="'+x(i*period/4)+'" y="'+(h-6)+'" text-anchor="middle">'+Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')+'</text>'
     }
   }
   series.forEach((values,j)=>{
     const line=values.map((v,i)=>(i?'L':'M')+x(i).toFixed(2)+' '+y(v).toFixed(2)).join('')
     if(!j)html+='<path fill="url(#'+grad+')" d="'+line+'V'+bottom+'H'+left+'Z"/>'
     html+='<path d="'+line+'" stroke="'+color[j]+'" stroke-width="'+(mini?1.6:2.3)+'" fill="none" stroke-linejoin="round"/>'
     if(!mini)html+='<circle cx="'+right+'" cy="'+y(values.at(-1))+'" r="4" fill="'+color[j]+'"/>'
   })
   if(!mini&&w>440){
     const index=hedges.map(t=>t-run.time+period).filter(i=>i>period*.25&&i<period*.75)
       .sort((a,b)=>Math.abs(a-period*.5)-Math.abs(b-period*.5))[0]
     if(index!=null){
       const cx=x(index),cy=y(series[0][index])
       html+='<path d="M'+cx+' 28V'+bottom+'" stroke="var(--dim)" stroke-dasharray="4 5"/><circle cx="'+cx+'" cy="'+cy+'" r="5" fill="var(--green)"/>'
       html+='<rect x="'+(cx-58)+'" y="1" width="116" height="25" fill="var(--soft)" stroke="var(--line)" rx="6"/><text x="'+cx+'" y="18" text-anchor="middle">Hedge adjusted</text>'
     }
   }
   svg.innerHTML=html
 }
 function plot(){
   if(!run)return
   const data=run.series.slice(-period-1)
   paths($('strategyPlot'),[0,1].map(i=>data.map(row=>row[i])))
   paths($('poolMini'),[pools.slice(-40)],true)
   paths($('pnlMini'),[data.slice(-40).map(r=>r[0])],true)
 }
 function calculate(){
   const raw=$('modelAmount').value.trim().replace(',','.')
   const size=Number(raw),thin=scenario==='Thin liquidity',capacity=thin?8:20
   const valid=/^\d+(\.\d{1,2})?$/.test(raw)&&size>=.01&&size<=10
   $('modelReview').disabled=!valid
   $('modelAmount').setAttribute('aria-invalid',String(!valid))
   text('modelDepth',capacity+' HYPE')
   if(!valid){
     for(const key of ['modelExposure','modelRatio','targetQty','residual','modelReceive','costs'])text(key,'—')
     text('decisionNote','Enter 0.01 to 10 WHYPE, up to two decimals.')
     text('riskText','Check amount')
     $('donut').style.setProperty('--ratio','0%')
     $('riskBars').style.setProperty('--ratio','0%')
     return
   }
   const pool=new Market(scenario,true,undefined,'HYPE')
   pool.price=run.price
   pool.limits.trigger=0
   const book=pool.snapshot()
   for(const side of [book.bids,book.asks])for(const level of side)level.size*=capacity/(pool.depth*pool.spec.unit)
   const q=pool.quote(size,book).sell
   const gross=size*pool.price,net=size*q.price,covered=Math.abs(q.hedge.qty),ratio=Math.round(100*covered/size)
   const percent=ratio+'%'
   const residual=q.residual<1e-8?0:q.residual
   text('modelExposure',amount(residual)+' HYPE')
   text('modelRatio',percent)
   for(const id of ['donut','riskBars'])$(id).style.setProperty('--ratio',percent)
   text('targetQty',amount(covered)+' HYPE')
   text('residual',amount(residual)+' HYPE residual')
   text('decisionNote',residual?'Depth limits the hedge to '+amount(covered)+' HYPE.':'Depth covers the entire sale.')
   text('riskText',residual?'Partial coverage':'Fully covered')
   text('modelReceive',net.toFixed(4))
   const rows=[['Reference price',usd(pool.price)],['Gross value',usd(gross)],['Pool spread',usd(gross-net-q.cost-q.reserve)],['Hedge cost',usd(q.cost)],['Risk reserve',usd(q.reserve)],['Effective price','$'+q.price.toFixed(4)]]
   $('costs').replaceChildren()
   for(const [label,v] of rows){
     const dt=document.createElement('dt'),dd=document.createElement('dd')
     dt.textContent=label;dd.textContent=v
     $('costs').append(dt,dd)
   }
   preview=amount(size)+' WHYPE → '+net.toFixed(4)+' USDC. Target short hedge: '+amount(covered)+' HYPE. Residual: '+amount(residual)+' HYPE.'
 }
 function reset(){
   run=new Market(scenario,true,undefined,'HYPE')
   pools=[];hedges=[]
   for(let i=0;i<180;i++){
     const position=run.perp
     run.step()
     if(position!==run.perp)hedges.push(run.time)
     pools.push(run.inventory*run.price+run.cash)
   }
   run.series.unshift([0,0])
   text('modelPool',usd(pools.at(-1)))
   text('modelPnl',signed(run.pnl))
   text('resultH',signed(run.pnl));text('resultU',signed(run.bare))
   $('modelEvents').replaceChildren()
   for(const [tick,action,n,p] of run.events.slice(0,12)){
     const row=$('modelEvents').insertRow()
     for(const value of [tick,action,amount(n),usd(p)])row.insertCell().textContent=value
   }
   calculate();plot()
 }
 function group(id,change){
   const buttons=[...$(id).querySelectorAll('button')]
   buttons.forEach((btn,i)=>btn.onclick=()=>{
     buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===btn)))
     change(btn.textContent,i)
   })
 }
 group('liquidityMode',value=>{scenario=value;reset()})
 group('periods',(_,i)=>{period=[30,60,180][i];plot()})
 $('modelAmount').oninput=calculate
 $('modelReview').onclick=()=>{text('dialogText',preview);$('swapDialog').showModal()}
 function details(show){
   $('decisionDetail').hidden=!show
   $('decisionMore').setAttribute('aria-expanded',show)
   text('decisionMore',show?'Hide details ↑':'View details ↗')
 }
 $('decisionMore').onclick=()=>details($('decisionDetail').hidden)
 new ResizeObserver(plot).observe($('strategyPlot'))
 reset()
 return {reset,details}
})()
