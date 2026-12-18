const test=require('node:test')
const assert=require('node:assert/strict')
const {parse,fmt,quote,encode,decode,verify}=require('./trading.js')
test('WHYPE and USDC keep all digits without floating point',()=>{
 for(const decimals of [18,6])for(const n of [1n,999999n,2n**128n-1n])
   assert.equal(parse(fmt(n,decimals),decimals),n)
 assert.equal(parse('0,000001',6),1n)
})
test('invalid precision, overflow and nonpositive amounts are rejected',()=>{
 for(const input of ['','-2','1e6','0.0000001','0','0x12','NaN','1,,2',String(2n**128n)])
   assert.throws(()=>parse(input,6))
})
test('contract rounding and minimum fill',()=>{
 assert.deepEqual(quote(5n*10n**17n,50000000n),{gross:25000000n,fee:75000n,net:24925000n})
 assert.throws(()=>quote(1n,50000000n))
 assert.equal(quote(10n**18n+1n,50000000n).fee,150001n)
})
test('static ABI encoding and malformed RPC responses',()=>{
 assert.equal(encode('514fcac7',1n),'0x514fcac7'+'0'.repeat(63)+'1')
 assert.throws(()=>encode('514fcac7',-1n))
 assert.deepEqual(decode('0x'+'f'.repeat(64)),[2n**256n-1n])
 for(const input of ['0x','0xzz','0x1','0x'+'0'.repeat(128)])assert.throws(()=>decode(input))
})
test('wrong chain, missing contract and unknown runtime fail closed',async()=>{
 await assert.rejects(verify(async()=>'0x1863d'),/Wrong RPC chain/)
 for(const code of ['0x','0x'+'aa'.repeat(3981)]){
  await assert.rejects(verify(async m=>m==='eth_chainId'?'0x185d9':code),/contract/)
 }
})
