'use strict'
// Values pinned to Elysium testnet. A future role rotation requires a reviewed pin update.
const pins=Object.freeze({
  chain:99801, hyper:998, age:300, minMargin:10000000n, gasCeiling:500000n, writesPerDay:0,
  market:'0x8ecd3371971a7af7af47b6af5ee3876c9cfe238155b094a6a0b7f9fd3e731067',
  amm:'0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8', mandate:'0xED3D0b118372155E55A406c35F2faf9F1Fd4e6bC',
  base:'0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234', usd:'0x7D29d8047B905000459c0E80c34a26CeedcB47b2',
  treasury:'0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d', guardian:'0xBBE4Bf2D53A4A752c0eF21573FA0162BddafCD12',
  reporter:'0x2d9c30b9BF8804f7f5F460dd813b3fAAFdf463e8', verifier:'0x29372e8Ca6CE268a20a3ED3b0b6FAC4F4BB4fa33',
  recoveryAdmin:'0x698717129dDD6Ea853802a8927E4a590710655D6',account:'0x88D4f9BFA99424E8849e5a0AC72d71B826C08E73',
  reconciler:'0x1F10CC82F0007430D6C9dddfabAd0CAb54cDE383', operator:'0x39fFB37776Ca2B8B9AE9642221F88B673c0F066f',
  witness:'0xBBE4Bf2D53A4A752c0eF21573FA0162BddafCD12',
  code:Object.freeze({
    amm:'0x548d3743ab3ea55c605ea4cd3f7c2b6000ee8817662511f582147d3e18cb2e8b',
    mandate:'0x9fc5034bcd2822900998a873e1727dfdeb759a80a889b502f83128499e6e2145',
    base:'0x5706be52f64875fee65a2cec0d80e47a23d8793cbe85d214b48445e2d05f5353',
    usd:'0x487e3e7ba0f6ef76ccd39c373954f0edcdfe15c8817bdca4ef73f6df3963e694'
  })
})
// Historical pins remain necessary to verify the pre-rotation receipts.
const nominated='0xCA54803244EB16Ad50e5C1dBEeef5Bad2Ec8f8c4'
// Deployments are build inputs. No environment switch, URL or wallet can select one.
const main=typeof VERIFIED_MAINNET==='undefined'?null:VERIFIED_MAINNET
const postRotation=main?Object.freeze({...main,code:Object.freeze(main.code),minMargin:BigInt(main.minMargin),gasCeiling:BigInt(main.gasCeiling)}):Object.freeze({...pins,witness:nominated,operator:'0x0000000000000000000000000000000000000000'})
const release='phase11-preflight-3'
const vars=Object.freeze({ENVIRONMENT:'elysium-testnet-dry-run',CHAIN_ID:'99801',AMM_ADDRESS:pins.amm,
  HEDGE_MANDATE_ADDRESS:pins.mandate,MARKET_ID:pins.market,DEDICATED_ACCOUNT:pins.account,
  AUTOMATION_ENABLED:'false',DRY_RUN:'true',AUTO_HEDGE_ENABLED:'false',GAS_CEILING:'500000',MAX_DAILY_WRITES:'0'})
class SafetyError extends Error {}
function check(ok,code){if(!ok)throw new SafetyError(code)}
function validate(env){
  check(Object.entries(vars).every(([k,v])=>env[k]===v),'INVALID_ENVIRONMENT')
  check(!Object.keys(env).some(k=>/PRIVATE_KEY|MNEMONIC|SEED|SECRET|PASSWORD|TOKEN/i.test(k)),'UNEXPECTED_SECRET')
}
function reason(err){
  // Never reflect an upstream error, payload, calldata or credential.
  if(err instanceof SafetyError&&/^[A-Z_]{2,50}$/.test(err.message))return err.message
  if(/Missing or stale account/i.test(err?.message))return 'INFO_INVALID_OR_STALE'
  if(/Reorganized or stale HyperEVM/i.test(err?.message))return 'L1_REORG_OR_STALE'
  if(/Malformed L1Read|Wrong HyperEVM|instrument or precision/i.test(err?.message))return 'L1_INVALID'
  if([429,-32017,-32005].includes(err?.status)||/cooldown|rate limit/i.test(err?.message))return 'RPC_THROTTLED'
  if([401,403].includes(err?.status))return 'RPC_FORBIDDEN'
  if([500,502,503,504].includes(err?.status)||/network or cors|unavailable/i.test(err?.message))return 'RPC_UNAVAILABLE'
  if(/invalid RPC (identity|envelope|error)/i.test(err?.message))return 'BAD_RPC_RESPONSE'
  if(/RPC rejected/i.test(err?.message))return 'RPC_REJECTED'
  if(/timed? ?out|abort/i.test(err?.message))return 'TIMEOUT'
  if(/open orders|outstanding exchange/i.test(err?.message))return 'OPEN_ORDERS'
  if(/stale|expired|later observation/i.test(err?.message))return 'STALE_OBSERVATION'
  return 'SOURCE_OR_VALIDATION_FAILED'
}
module.exports={postRotation,release,pins,nominated,vars,validate,check,reason,SafetyError}
