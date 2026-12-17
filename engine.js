const BookPricing=typeof require==='function'?require('./pricing.js'):Pricing
class Market {
  constructor(scenario='Normal',hedging=true,readBook=BookPricing.synthetic,base='ETH'){
    this.readBook=readBook
    this.spec=BookPricing.asset(base)
    this.target=50*this.spec.unit
    Object.assign(this,{scenario,hedging,price:this.spec.price,inventory:this.target,cash:150000,perp:0,
      gross:0,cost:0,funding:0,volume:0,time:0,spread:0,peak:0,drawdown:0,halted:false,blocked:0,fees:0,impact:0,seed:147,events:[],series:[[0,0]]})
    this.limits={trigger:8000,exposure:60000,loss:15000,maxSize:5*this.spec.unit}
  }
  configure({trigger,exposure,loss,maxSize}){
    if(![trigger,exposure,loss,maxSize].every(Number.isFinite)||
       trigger<100||trigger>exposure||exposure>150000||loss<100||loss>100000||
       maxSize<this.spec.min||maxSize>10*this.spec.unit)throw new RangeError('Check limits. Hedge threshold must not exceed maximum exposure.')
    this.limits={trigger,exposure,loss,maxSize}
    this.checkLoss()
  }
  checkLoss(){
    this.peak=Math.max(this.peak,this.pnl)
    this.drawdown=Math.max(this.drawdown,this.peak-this.pnl)
    if(this.pnl<=-this.limits.loss)this.halted=true
  }
  get exposure(){return Math.abs(this.delta)*this.price}
  get floor(){return Math.abs(this.perp)*this.price/5}
  get restricted(){return this.exposure>=this.limits.exposure||this.margin<this.floor||this.offline}
  get state(){
    if(this.halted)return 'Loss stop'
    if(this.stale)return 'Oracle stale'
    if(this.offline)return 'Hedge offline'
    if(this.restricted)return 'Reduce only'
    if(!this.hedging)return 'Hedge off'
    return this.depth<=1?'Thin book':'Normal'
  }
  random(){
    this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0
    return this.seed/4294967296
  }
  // Compatibility for the original ETH simulator API.
  get eth(){return this.inventory}
  set eth(value){this.inventory=value}
  get delta(){return this.inventory-this.target+this.perp}
  get bare(){return this.cash+this.inventory*this.price-300000}
  get pnl(){return this.bare+this.gross-this.cost+this.funding}
  get margin(){return 40000+this.gross-this.cost+this.funding}
  get stale(){return this.scenario==='Oracle outage' && this.time>=20}
  get depth(){return this.scenario==='Thin liquidity'?1:this.scenario==='Liquidity crisis'&&this.time>=20 ? .25 : 10}
  get offline(){return this.scenario==='Hedge outage' && this.time>=20}
  snapshot(){
    if(this.stale)return null
    try{
      const book=this.readBook({price:this.price,time:this.time,depth:this.depth,scenario:this.scenario,base:this.spec.base})
      return BookPricing.valid(book,this.time*1000,this.price,this.spec.base)?book:null
    }catch{return null}
  }
  quote(size,book=this.snapshot()){
    if(!book)return {error:'Quotes paused — stale or invalid market data.'}
    if(this.halted)return {error:'Loss stop active. Reset to restart.'}
    if(!Number.isFinite(size)||size<this.spec.min||size>this.limits.maxSize)
      return {error:'Enter '+this.spec.min+' up to '+this.limits.maxSize+' '+this.spec.base+'.'}
    const buy=BookPricing.quote(this,book,size,'buy')
    const sell=BookPricing.quote(this,book,size,'sell')
    return {buy,sell,ask:buy.price,bid:sell.price}
  }
  log(action,qty,price){
    this.events.unshift([this.time,action,qty,price])
    this.events.length=Math.min(this.events.length,100)
  }
  trade(side,size){
    if(!['buy','sell'].includes(side))return 'Invalid side.'
    const q=this.quote(size)
    if(q.error||q[side].error)return q.error||q[side].error
    const change=side==='buy'?-size:size
    const price=q[side].price
    this.spread+=change*(this.price-price)
    this.inventory+=change
    this.cash-=change*price
    this.volume+=size*price
    this.log(side==='buy'?'Pool sold':'Pool bought',change,price)
    this.checkLoss()
    return ''
  }
  step(){
    if(this.halted)return
    this.time++
    const move=this.random()-.49
    const side=this.random()>.51?'buy':'sell'
    const size=Math.round((.2+this.random()*2.6)*100)*this.spec.unit/100
    const old=this.price
    const drift=this.scenario==='Bull market' ? .00065:this.scenario==='Bear market'?-.00065:0
    const volatility=this.scenario==='High volatility' ? .016:.002
    this.price*=this.scenario==='Flash crash'&&this.time===30 ? .94 : 1+drift+move*volatility
    this.gross+=this.perp*(this.price-old)
    this.funding-=this.perp*this.price*move*.000001
    this.checkLoss()
    const book=this.snapshot()
    if(book&&!this.halted&&!this.offline&&!this.stale&&this.hedging&&this.exposure>=this.limits.trigger){
      const cap=Math.max(0,this.margin)*4.75/this.price
      const target=Math.min(cap,Math.max(-cap,this.target-this.inventory))
      const fill=BookPricing.walk(book,target-this.perp,this.price)
      const qty=fill.qty
      if(qty){
        this.fees+=fill.fee
        this.impact+=fill.impact
        this.cost=this.fees+this.impact
        this.perp+=qty
        this.log('Perp hedge',qty,fill.vwap)
      }
    }
    this.checkLoss()
    if(this.trade(side,size))this.blocked++
    this.series.push([this.pnl,this.bare])
    if(this.series.length>180)this.series.shift()
  }
}
if(typeof module!=='undefined')module.exports=Market
