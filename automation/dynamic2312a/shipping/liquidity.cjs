'use strict'
// An absent side is conclusive only on a current, scoped, usable book.
// A failed response, stale snapshot or missing field conveys no such fact.
function gap(x,now,pt=false){
 const t=(en,br)=>pt?br:en
 if(!x||![99801,99901].includes(x.chain))return ''
 if(x.market?.paused===true)return t('Market paused','Mercado pausado')
 if(x.errors?.book||x.errors?.context)return t('Market source unavailable','Fonte de mercado indisponível')
 if(!x.book)return ''
 if(!x.freshInfo||![x.started,x.stamp,x.book.time].every(n=>Number.isSafeInteger(n)&&n<=now&&now-n<15000))
  return t('Depth expired','Profundidade vencida')
 const {bids,asks}=x.book
 if(!Array.isArray(bids)||!Array.isArray(asks))return t('Invalid market data','Dados de mercado inválidos')
 if(!bids.length||!asks.length)return t(!asks.length&&!bids.length?'No bids or asks':!asks.length?'No asks':'No bids',
  !asks.length&&!bids.length?'Sem ofertas de compra ou venda':!asks.length?'Sem ofertas de venda':'Sem ofertas de compra')
 if(x.sourceGap||bids[0].price>=asks[0].price)return t('Sources disagree','Fontes divergentes')
 return ''
}
module.exports={gap}
