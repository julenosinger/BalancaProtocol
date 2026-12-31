'use strict'
// An absent side is conclusive only on a current, scoped, usable book.
// A failed response, stale snapshot or missing field conveys no such fact.
function gap(x,now,pt=false){
 const t=(en,br)=>pt?br:en
 if(!x||![99801,99901].includes(x.chain))return ''
 if(x.market?.paused===true)return t('Market paused','Mercado pausado')
 if(x.errors?.book||x.errors?.context||x.errors?.external)return t('Market source unavailable','Fonte de mercado indisponível')
 if(!x.book)return x.chain===99801?t('Depth not verified','Profundidade não verificada'):''
 if(!x.freshInfo||![x.started,x.stamp,x.book.time].every(n=>Number.isSafeInteger(n)&&n<=now&&now-n<15000))
  return t('Depth expired','Profundidade vencida')
 const {bids,asks}=x.book
 const side=(rows,ascending)=>{
  if(!Array.isArray(rows)||rows.length>20)return false
  for(let i=0;i<rows.length;i++){
   const level=rows[i]
   if(typeof level?.price!=='bigint'||level.price<=0n)return false
   if('size' in level&&(typeof level.size!=='bigint'||level.size<=0n))return false
   if(i&&(ascending?level.price<=rows[i-1].price:level.price>=rows[i-1].price))return false
  }
  return true
 }
 if(!side(bids,false)||!side(asks,true))return t('Invalid market data','Dados de mercado inválidos')
 if(!bids.length||!asks.length)return t(!asks.length&&!bids.length?'No bids or asks':!asks.length?'No asks':'No bids',
  !asks.length&&!bids.length?'Sem ofertas de compra ou venda':!asks.length?'Sem ofertas de venda':'Sem ofertas de compra')
 if(x.sourceGap||bids[0].price>=asks[0].price||x.chain===99801&&
  (typeof x.mark!=='bigint'||typeof x.oracle!=='bigint'||x.mark<=0n||x.oracle<=0n||
   (x.mark>x.oracle?x.mark-x.oracle:x.oracle-x.mark)*100n>x.oracle))return t('Sources disagree','Fontes divergentes')
 // The independent clocked window can only add a veto. A healthy
 // sample is not a signature, a quote or an exemption from live checks.
 if(x.chain===99801&&x.riskWindow!=null){
  const w=x.riskWindow
  if(!information(x,now)||![w.basisVeto,w.incompleteBook].every(n=>Number.isInteger(n)&&n>=0&&n<=6))
   return t('Risk observation expired','Observação de risco vencida')
  if(w.basisVeto)return t('Recent index divergence','Divergência recente do índice')
  if(w.incompleteBook)return t('Recent one-sided book','Livro unilateral recente')
 }
 return ''
}
function information(x,now,pt=false){
 const r=x?.riskWindow
 if(x?.chain!==99801||r?.executable!==false||r.end!==Math.floor(now/60000)*60000||
    typeof r.stressBps!=='string'||!/^\d{1,40}$/.test(r.stressBps)||!Number.isInteger(r.actual)||
    r.actual<0||r.actual>6||r.missing!==6-r.actual)return ''
 return (pt?'Estresse observado ':'Observed stress ')+r.stressBps+(pt?' pb · minutos com negócios ':' bps · minutes with trades ')+r.actual+'/6'
}
module.exports={gap,information}
