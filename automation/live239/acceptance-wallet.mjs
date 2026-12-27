// Bound only to the private execution service for the funded acceptance run.
// No general RPC method, arbitrary spender, remote destination or digest.
import {WorkerEntrypoint} from 'cloudflare:workers'
import {Wallet,Interface} from '../../vault/node_modules/ethers/lib.esm/index.js'
import codec from '../../vault/intent239.cjs'
import c from './release.json' with {type:'json'}
import p from './acceptance.json' with {type:'json'}
import pricing from './policy.cjs'
const {check,erc,encode,predict,types}=codec
const wrap=new Interface(['function deposit() payable'])
function context(env){
 const wallet=new Wallet(env.EXECUTOR_239_GAS_KEY)
 const owner=wallet.address
 check(owner===env.EXECUTOR_239_ADDRESS&&[p.addresses[1],p.addresses[2]].includes(owner),'IDENTITY')
 return {owner,wallet,buy:owner===p.addresses[2],trader:predict(c.router,c.implementation,owner)}
}
export default class Acceptance extends WorkerEntrypoint{
 fetch(){return new Response(null,{status:404})}
 async setup(kind,price){
  const {wallet,buy,trader}=context(this.env)
  const maxFeePerGas=BigInt(price)
  check(maxFeePerGas>1000000n&&maxFeePerGas<=600000000n,'PRICE')
  const tx={type:2,chainId:99901,maxFeePerGas,maxPriorityFeePerGas:1000000n,gasLimit:100000n}
  if(!buy&&kind==='wrap')return wallet.signTransaction({...tx,nonce:0,to:c.tokens[0],data:wrap.encodeFunctionData('deposit'),value:BigInt(p.wrap)})
  check(kind==='approve','METHOD')
  return wallet.signTransaction({...tx,nonce:buy?0:1,to:c.tokens[+buy],data:erc.encodeFunctionData('approve',[trader,buy?p.buyMax:p.wrap]),value:0n})
 }
 async authorize(i,tape){
  const {wallet,buy,owner,trader}=context(this.env)
  const now=Date.now()
  check(i.owner===owner&&i.trader===trader&&i.buy===buy&&i.size===p.trade&&i.nonce==='0'&&i.marketNonce==='0','SCOPE')
  check(Number(i.validAfter)*1000<=now+1500&&Number(i.validAfter)*1000>now-15000&&Number(i.expires)-Number(i.validAfter)===300,'FRESH')
  check(BigInt(i.executorFee)>0n&&BigInt(i.executorFee)<=BigInt(c.executorFeeCaps[+buy]),'FEE')
  const q=pricing.limit(tape,buy,BigInt(p.trade),now)
  check(BigInt(i.maxPoolFee)<=q.maxPoolFee&&BigInt(i.maxIn)<=BigInt(buy?p.buyMax:p.wrap)&&
    BigInt(i.minOut)>=q.minimum&&BigInt(i.maxIn)-BigInt(i.executorFee)<=q.maximum&&
    (buy||BigInt(i.minOut)>=BigInt(p.sellMin)),'BOUNDS')
  const {domain}=encode(c,i)
  return wallet.signTypedData(domain,types,i)
 }
}
