class Market {
  constructor(scenario='Normal',hedging=true){
    Object.assign(this,{scenario,hedging,price:3000,eth:50,cash:150000,perp:0,
      gross:0,cost:0,funding:0,volume:0,time:0,spread:0,peak:0,drawdown:0,halted:false,blocked:0,fees:0,impact:0,seed:147,events:[],series:[[0,0]]})
    this.limits={trigger:8000,exposure:60000,loss:15000,maxSize:5}
  }
  configure({trigger,exposure,loss,maxSize}){
    if(![trigger,exposure,loss,maxSize].every(Number.isFinite)||
       trigger<100||trigger>exposure||exposure>150000||loss<100||loss>100000||
       maxSize<.01||maxSize>10)throw new RangeError('Check limits. Hedge threshold must not exceed maximum exposure.')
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
    return this.depth===1?'Thin book':'Normal'
  }
  random(){
    this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0
    return this.seed/4294967296
  }
  get delta(){return this.eth-50+this.perp}
  get bare(){return this.cash+this.eth*this.price-300000}
  get pnl(){return this.bare+this.gross-this.cost+this.funding}
  get margin(){return 40000+this.gross-this.cost+this.funding}
  get stale(){return this.scenario==='Oracle outage' && this.time>=20}
  get depth(){return this.scenario==='Thin liquidity'?1:this.scenario==='Liquidity crisis'&&this.time>=20 ? .25 : 10}
  get offline(){return this.scenario==='Hedge outage' && this.time>=20}
  quote(size){
    // Estimate marginal hedge impact for the quoted order against synthetic depth.
    const edge=(5+2*size/this.depth+(this.offline?20:0)+(this.scenario==='High volatility'?8:0))/10000
    const mid=this.price*(1-(this.eth-50)*0.00024)
    return {bid:mid-this.price*edge,ask:mid+this.price*edge}
  }
  log(action,qty,price){
    this.events.unshift([this.time,action,qty,price])
    this.events.length=Math.min(this.events.length,100)
  }
  trade(side,size){
    if(!['buy','sell'].includes(side)||!Number.isFinite(size)||size<=0||size>this.limits.maxSize)return 'Enter more than 0 and up to '+this.limits.maxSize+' ETH.'
    if(this.halted)return 'Loss stop active. Reset to restart.'
    if(this.stale)return 'Quotes paused — stale oracle.'
    const change=side==='buy'?-size:size
    const price=this.quote(size)[side==='buy'?'ask':'bid']
    if(this.eth+change<0||this.cash-change*price<0)return 'Insufficient pool inventory.'
    const projected=Math.abs(this.delta+change)*this.price
    if(projected>=this.exposure && (this.restricted||projected>this.limits.exposure))
      return 'Exposure limit reached. Only risk-reducing orders are allowed.'
    this.spread+=change*(this.price-price)
    this.eth+=change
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
    const size=Math.round((.2+this.random()*2.6)*100)/100
    const old=this.price
    const drift=this.scenario==='Bull market' ? .00065:this.scenario==='Bear market'?-.00065:0
    const volatility=this.scenario==='High volatility' ? .016:.002
    this.price*=this.scenario==='Flash crash'&&this.time===30 ? .94 : 1+drift+move*volatility
    this.gross+=this.perp*(this.price-old)
    this.funding-=this.perp*this.price*move*.000001
    this.checkLoss()
    if(!this.halted&&!this.offline&&!this.stale&&this.hedging&&this.exposure>=this.limits.trigger){
      const cap=Math.max(0,this.margin)*4.75/this.price
      const target=Math.min(cap,Math.max(-cap,50-this.eth))
      const qty=Math.sign(target-this.perp)*Math.min(Math.abs(target-this.perp),this.depth)
      if(qty){
        const notional=Math.abs(qty)*this.price
        this.fees+=notional*.00035
        this.impact+=notional*.0002*Math.abs(qty)/this.depth
        this.cost=this.fees+this.impact
        this.perp+=qty
        this.log('Perp hedge',qty,this.price)
      }
    }
    this.checkLoss()
    if(this.trade(side,size))this.blocked++
    this.series.push([this.pnl,this.bare])
    if(this.series.length>180)this.series.shift()
  }
}
if(typeof module!=='undefined')module.exports=Market
