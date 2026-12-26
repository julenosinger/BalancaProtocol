'use strict'
// Display only. A public observation never promotes a local pending transaction.
const {formatUnits}=require('ethers')
const lower=s=>typeof s==='string'?s.toLowerCase():''
function amount(c,address,n){
 if(!address||n==null||!/^\d+$/.test(String(n)))return ''
 if(lower(address)===lower(c.wrapped))return formatUnits(n,18)+' WHYPE'
 if(lower(address)===lower(c.usdc))return formatUnits(n,6)+' USDC'
 return ''
}
function exchange(c,buy,input,output){
 const sent=amount(c,buy?c.usdc:c.wrapped,input),received=amount(c,buy?c.wrapped:c.usdc,output)
 return sent&&received?sent+' → '+received:''
}
function wallet(c,owner,row){
 if(!owner||c.chain!==row?.chain||lower(row.tx?.from)!==lower(owner))return null
 try{
  const {erc,wrapper,abi}=require('./operations.cjs'),{kind,tx,atomic}=row
  if(kind==='swap'){
   if(atomic)return exchange(c,atomic.buy,atomic.input,atomic.output)
   const [buy,,input,output]=abi.decodeFunctionData('swap',tx.data)
   return exchange(c,buy,input,output)
  }
  if(kind==='approve')return amount(c,tx.to,erc.decodeFunctionData('approve',tx.data)[1])
  if(kind==='wrap')return formatUnits(tx.value,18)+' HYPE → WHYPE'
  if(kind==='unwrap')return amount(c,tx.to,wrapper.decodeFunctionData('withdraw',tx.data)[0])+' → HYPE'
  if(kind==='withdraw'||kind==='deposit'){
   const [token,n]=abi.decodeFunctionData(kind,tx.data)
   return amount(c,token,n)
  }
 }catch{} // Keep a legacy record readable even if the ABI is unavailable.
 return ''
}
function event(c,kind,data,finalHeight,height,pt=false){
 const f=data?.fields||data||{}
 if(f.chain!=null&&Number(f.chain)!==c.chain)return null
 let value='',fee=''
 try{
  if(kind==='Swap'&&f.quote)value=exchange(c,f.buy,f.quote.input,f.quote.output)
  if(kind==='Capital'&&['deposit','withdraw'].includes(f.flow))value=f.flow+' · '+amount(c,f.token,f.amount)
  if(kind==='PositionReconciled'&&f.freeMargin!=null)value=(pt?'Margem livre ':'Free margin ')+formatUnits(f.freeMargin,6)+' USDC'
  if(f.feeWei!=null)fee=formatUnits(f.feeWei,18)+' HYPE'
 }catch{}
 const final=Number.isSafeInteger(+height)&&+height>0&&Number.isSafeInteger(+finalHeight)&&+height<=+finalHeight
 return {value,fee,status:final?(pt?'Finalizada':'Finalized'):(pt?'Registrada · finalidade não verificada':'Recorded · finality unverified')}
}
module.exports={event,wallet,amount}
