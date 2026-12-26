// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
// Copied into the isolated forge test directory only by the pinned fork job.
import {IntentSettlement239} from "../src/IntentSettlement239.sol";
import {AtomicAMM} from "../src/AtomicAMM.sol";
import {LocalArb239} from "./Arb239.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

interface ForkVm239 {
 function envBytes(string calldata) external returns (bytes memory);
 function envAddress(string calldata) external returns (address);
 function envBytes32(string calldata) external returns (bytes32);
 function envUint(string calldata) external returns (uint256);
 function allowCheatcodes(address) external;
 function setBlockhash(uint256,bytes32) external;
 function deal(address,uint256) external;
 function etch(address,bytes calldata) external;
 function startPrank(address) external;
 function stopPrank() external;
}
contract LocalCreate239 {
 function make(AtomicAMM pool) external returns(IntentSettlement239){
  return new IntentSettlement239{salt:bytes32(0)}(pool);
 }
}
contract Fork239 {
 ForkVm239 constant vm=ForkVm239(address(uint160(uint256(keccak256("hevm cheat code")))));
 event RefusedLimit(uint256 signedMinimum,uint256 offeredOutput);
 event PinnedFill(bytes32 id,uint256 paid,uint256 received,uint256 revision,uint256 chargedFee);
 function testRealV5Fork() external {
  require(block.chainid==99901 && block.number==vm.envUint("PIN_HEIGHT"),"chain");
  // The generic EVM fork does not import the ArbSys hash ring. Supply
  // only the exact Elysium parent independently confirmed by two providers.
  vm.setBlockhash(block.number-1,vm.envBytes32("PIN_PARENT"));
  require(blockhash(block.number-1)==vm.envBytes32("PIN_PARENT"),"anchor");
  AtomicAMM pool=AtomicAMM(vm.envAddress("MARKET"));
  require(address(pool).codehash==vm.envBytes32("MARKET_CODE"),"code");
  IERC20 base=IERC20(pool.base());
  IERC20 usd=IERC20(pool.usd());
  address owner=vm.envAddress("DISPOSABLE");
  address maker=vm.envAddress("MAKER");
  require(maker.code.length==0 && owner.code.length==0 && owner.balance==0,"not empty");
  // Reproduce the ArbSys surface from the fork's real parent, chain and height.
  vm.etch(address(100),type(LocalArb239).runtimeCode);
  vm.etch(maker,type(LocalCreate239).runtimeCode);
  // The disposable test factory is injected, so Forge did not register it
  // as test code at creation. The public AMM and tokens never get this flag.
  require(maker.codehash==keccak256(type(LocalCreate239).runtimeCode));
  vm.allowCheatcodes(maker);
  IntentSettlement239 router=LocalCreate239(maker).make(pool);
  require(address(router)==vm.envAddress("ROUTER"),"router address");
  address trader=router.traderFor(owner);
  require(trader==vm.envAddress("TRADER") && trader.code.length==0,"trader");
  require(base.balanceOf(owner)==0 && usd.balanceOf(owner)==0 && base.balanceOf(trader)==0,"balances");
  uint256 budget=vm.envUint("FORK_BUDGET");
  uint256 floor=vm.envUint("FORK_MIN");
  uint256 offered=vm.envUint("FORK_OFFER");
  require((budget==500000000000000 && floor==30000) ||
          (budget==2000000000000000 && floor==139328),"scenario");
  // Disposable native gas on the local VM only. No ERC20 state overrides,
  // no treasury impersonation, no public calls except the fork reads.
  vm.deal(owner,budget);
  vm.startPrank(owner);
  (bool funded,)=address(base).call{value:budget}(abi.encodeWithSignature("deposit()"));
  require(funded && base.balanceOf(owner)==budget,"wrap");
  require(base.approve(trader,budget),"approve");
  vm.stopPrank();
  uint256 rev=pool.revision();
  (,,,uint128 fees)=pool.ledger(address(usd));
  bytes memory data=vm.envBytes("CALLDATA_LOCAL");
  require(bytes4(data)==IntentSettlement239.execute.selector,"selector");
  (bool ok,bytes memory result)=address(router).call(data);
  if(offered<floor){
   require(!ok && keccak256(result)==keccak256(abi.encodeWithSignature("Error(string)","order")),"expected order refusal");
   require(base.balanceOf(owner)==budget && usd.balanceOf(owner)==0 && base.balanceOf(trader)==0,"refusal assets");
   require(base.allowance(owner,trader)==budget && router.nonces(owner)==0 && pool.nonces(trader)==0,"refusal allowance");
   require(pool.revision()==rev && trader.code.length==0,"refusal revision");
   emit RefusedLimit(floor,offered);
   return;
  }
  if(!ok)assembly ("memory-safe") {revert(add(result,32),mload(result))}
  bytes32 fill=abi.decode(result,(bytes32));
  require(fill!=0 && pool.nonces(trader)==1 && router.nonces(owner)==1,"nonce");
  require(base.balanceOf(owner)==0 && usd.balanceOf(owner)>=floor && usd.balanceOf(owner)==offered,"economic bounds");
  require(base.allowance(owner,trader)==0 && base.allowance(trader,address(pool))==0,"residual allowance");
  require(base.balanceOf(trader)==0 && usd.balanceOf(trader)==0,"residual assets");
  (,,,uint128 afterFee)=pool.ledger(address(usd));
  require(afterFee>=fees && afterFee-fees<=200 && pool.revision()>rev,"fee");
  (uint256 a,uint256 b)=pool.reconcile(address(base));
  require(a==b,"base ledger");
  (a,b)=pool.reconcile(address(usd));
  require(a==b,"quote ledger");
  emit PinnedFill(fill,budget,usd.balanceOf(owner),pool.revision(),afterFee-fees);
 }
}
