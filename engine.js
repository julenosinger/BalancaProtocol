class Market {
  constructor(scenario='Normal',hedging=true){
    Object.assign(this,{scenario,hedging,price:3000,eth:50,cash:150000,perp:0,
      gross:0,cost:0,funding:0,volume:0,time:0,seed:147,events:[],series:[[0,0]]})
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
  get depth(){return this.scenario==='Thin liquidity'?1:10}
  get offline(){return this.scenario==='Hedge outage' && this.time>=20}
  quote(size){
    const edge=(5+2*size/this.depth+(this.offline?20:0))/10000
    const mid=this.price*(1-(this.eth-50)*0.00024)
    return {bid:mid-this.price*edge,ask:mid+this.price*edge}
  }
  log(action,qty,price){
    this.events.unshift([this.time,action,qty,price])
    this.events.length=Math.min(this.events.length,100)
  }
  trade(side,size){
    if(!['buy','sell'].includes(side)||!Number.isFinite(size)||size<=0||size>5)return 'Enter more than 0 and up to 5 ETH.'
    if(this.stale)return 'Quotes paused — stale oracle.'
    const change=side==='buy'?-size:size
    const price=this.quote(size)[side==='buy'?'ask':'bid']
    if(this.eth+change<0||this.cash-change*price<0)return 'Insufficient pool inventory.'
    if(Math.abs(this.delta+change)>Math.abs(this.delta) &&
      (Math.abs(this.delta+change)*this.price>60000||this.margin<Math.abs(this.perp)*this.price/5||
      (this.offline&&Math.abs(this.delta+change)*this.price>8000)))return 'Exposure limit reached.'
    this.eth+=change
    this.cash-=change*price
    this.volume+=size*price
    this.log(side==='buy'?'Pool sold':'Pool bought',change,price)
    return ''
  }
  step(){
    this.time++
    const move=this.random()-.49
    const side=this.random()>.51?'buy':'sell'
    const size=Math.round((.2+this.random()*2.6)*100)/100
    const old=this.price
    this.price*=this.scenario==='Flash crash'&&this.time===30?.94:1+move*.002
    this.gross+=this.perp*(this.price-old)
    this.funding-=this.perp*this.price*move*.000001
    if(!this.offline&&!this.stale&&this.hedging&&Math.abs(this.delta)*this.price>=8000){
      const cap=Math.max(0,this.margin)*4.75/this.price
      const target=Math.min(cap,Math.max(-cap,50-this.eth))
      const qty=Math.sign(target-this.perp)*Math.min(Math.abs(target-this.perp),this.depth)
      if(qty){
        this.cost+=Math.abs(qty)*this.price*(.00035+.0002*Math.abs(qty)/this.depth)
        this.perp+=qty
        this.log('Perp hedge',qty,this.price)
      }
    }
    this.trade(side,size)
    this.series.push([this.pnl,this.bare])
    if(this.series.length>180)this.series.shift()
  }
}
if(typeof module!=='undefined')module.exports=Market
