'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const E=require('../../../vault/node_modules/ethers')
const {ledger}=require('./lp-ledger.cjs')
test('fee attribution follows ownership through entry, secondary transfer and paused withdrawal',()=>{
 const addr=x=>E.getAddress(E.toBeHex(x,20)),word=x=>E.toBeHex(x,32)
 const [zero,alice,bob,carol]=[0,1,2,3].map(addr)
 const cfg={chain:99901,pool:addr(4),hedge:addr(5),executor:addr(6),market:word(7),owner:alice}
 const abi=['event Halt(bool paused,uint256 revision)','event TradingEnabled(uint256 revision)',
 'event Transfer(address indexed from,address indexed to,uint256 value)',
 'event Settled(bytes32 indexed intent,address indexed owner,uint256 indexed nonce,bool buy,uint256 input,uint256 output,uint256 poolFee,uint256 executorFee,uint256 revision)',
 ...['Joined','Exited'].map(k=>'event '+k+'(address indexed owner,uint256 shares,uint256 amountBase,uint256 amountUSD,uint256 revision)')]
 const iface=new E.Interface(abi),logs=[]
 const emit=(blockNumber,name,...args)=>logs.push({blockNumber,blockHash:word(blockNumber),transactionHash:word(10+blockNumber),
  index:logs.length,removed:false,address:cfg.pool,...iface.encodeEventLog(iface.getEvent(name),args)})
 emit(1,'Halt',true,0);emit(2,'Halt',false,1)
 emit(3,'Transfer',zero,alice,100);emit(3,'Joined',alice,100,100,1000,2)
 emit(4,'TradingEnabled',3);emit(5,'Settled',word(40),carol,0,false,10,90,4,1,4)
 emit(6,'Transfer',zero,bob,100);emit(6,'Joined',bob,100,110,910,5)
 emit(7,'Transfer',bob,alice,50)
 emit(8,'Settled',word(41),carol,1,true,100,10,5,2,6)
 emit(9,'Halt',true,7)
 emit(10,'Transfer',alice,zero,150);emit(10,'Exited',alice,150,157,1440,8)
 emit(10,'Transfer',cfg.executor,alice,0)
 emit(10,'Transfer',cfg.hedge,bob,0)
 const s={rev:8n,capital:5n,paused:true,at:{blockTag:10},block:word(10),shares:0n,x:53n,y:480n,supply:50n,fee:9n}
 const run=()=>ledger(cfg,abi,s,logs)
 const x=run()
 a.equal(x.attributedFeeFloorUSDC,7n);a.equal(x.fractionalEvents,1)
 a.equal(x.redeemedWHYPE,157n);a.equal(x.redeemableUSDC+x.additionalClaimUSDC,0n)
 cfg.owner=bob;s.shares=50n
 const y=run()
 a.equal(y.attributedFeeFloorUSDC,1n);a.equal(y.redeemableUSDC,480n)
 a.equal(y.outgoingShares,50n)
 a.throws(()=>ledger(cfg,abi,s,logs.filter(l=>l.blockNumber!==7)),/LP_/)
 logs[5].removed=true;a.throws(run,/LP_ORDER/);logs[5].removed=false
 logs[6].transactionHash=word(20);a.throws(run,/LP_PAIR/)
})
