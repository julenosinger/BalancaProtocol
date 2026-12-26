import {keccak256,getCreateAddress,toQuantity} from '../../vault/node_modules/ethers/lib.esm/index.js'
import p from './plan-99901.json' with {type:'json'}
import a from './creation-99901.json' with {type:'json'}
export {p,a}
export const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase()
export function check(ok,code){if(!ok)throw Error(code)}
export function envelope(){
 check(p.chain===99901 && p.nonce===20 && p.from==='0x228DD6CfE98D736B2EF5e21e3E9e520528549822'&&
  p.address==='0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633'&&p.implementation==='0x363E6ca5e9df57E9CD34F8A28BB2E60DB59A2797'&&
  p.pool==='0xC80648b76312C2F0D8867811e0a4488F6CA001F6'&&p.creationHash==='0xa547a1f423b67e1490ead82c27415b1a6ae05713f3510a131bf7f01eb364b7e1','PLAN')
 check(a.chain===p.chain&&a.market===p.pool&&a.creationHash===p.creationHash&&keccak256(a.creation)===p.creationHash&&
  a.creation.endsWith('0'.repeat(24)+p.pool.slice(2).toLowerCase())&&getCreateAddress({from:p.from,nonce:p.nonce})===p.address&&
  getCreateAddress({from:p.address,nonce:1})===p.implementation,'BYTES')
 check(p.gasLimit==='3760862'&&p.maxFeePerGas==='1000000000'&&p.maxPriorityFeePerGas==='0'&&
  BigInt(p.gasLimit)*BigInt(p.maxFeePerGas)===3760862000000000n&&p.cap==='3760862000000000','CAP')
 return {type:'0x2',chainId:toQuantity(p.chain),from:p.from,nonce:toQuantity(p.nonce),value:'0x0',gas:toQuantity(p.gasLimit),
  maxFeePerGas:toQuantity(p.maxFeePerGas),maxPriorityFeePerGas:'0x0',data:a.creation}
}
export async function confirmWallet(wallet){
 const call=(method,params=[])=>wallet.request({method,params})
 const [net,accounts]=await Promise.all([call('eth_chainId'),call('eth_accounts')])
 check(Number(net)===p.chain,'CHAIN')
 check(same(accounts[0],p.from),'ACCOUNT')
}
export async function walletState(wallet){
 await confirmWallet(wallet)
 const call=(method,...params)=>wallet.request({method,params})
 const [n,m,b,c,i]=await Promise.all([call('eth_getTransactionCount',p.from,'latest'),call('eth_getTransactionCount',p.from,'pending'),
  call('eth_getBalance',p.from,'latest'),call('eth_getCode',p.address,'latest'),call('eth_getCode',p.implementation,'latest')])
 check(c==='0x'&&i==='0x','EXISTS')
 check(Number(n)===p.nonce&&Number(m)===p.nonce,'NONCE')
 check(BigInt(b)>=BigInt(p.cap),'FUNDS')
 await confirmWallet(wallet)
}
export function verifyTx(tx,hash){
 const e=envelope()
 check(tx&&tx.hash===hash&&tx.to===null&&same(tx.from,p.from)&&tx.input===e.data&&
  (!tx.accessList||tx.accessList.length===0)&&['type','chainId','value','gas','nonce','maxFeePerGas','maxPriorityFeePerGas']
  .every(k=>typeof tx[k]==='string'&&BigInt(tx[k])===BigInt(e[k])),'CHANGED')
}
