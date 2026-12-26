// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AtomicBase,Token} from "./Atomic.t.sol";
import {SwapIntent,IntentSettlement239} from "../src/IntentSettlement239.sol";

interface IScenario239 {function scenario(uint8 action, bool second) external;}

contract Sequence239 {
    IScenario239 immutable test;
    constructor(IScenario239 target){test=target;}
    function step(uint8 action,bool second) external {test.scenario(action,second);}
}

contract Stateful239 is AtomicBase {
    IntentSettlement239 r;
    Sequence239 handler;
    mapping(address=>uint256) private completed;
    mapping(address=>uint256) private cancelled;
    mapping(bytes32=>bool) private consumed;
    address[2] users;
    uint256 total;
    uint256 expectedFees;

    function setUp() public override {
        super.setUp();
        users = [vm.addr(91),vm.addr(92)];
        r = new IntentSettlement239(v);
        handler = new Sequence239(IScenario239(address(this)));
    }

    function targetContracts() external view returns(address[] memory a){
        a=new address[](1);
        a[0]=address(handler);
    }

    function scenario(uint8 action,bool second) external {
        require(msg.sender==address(handler));
        uint256 key=second?92:91;
        address holder=vm.addr(key);
        address adapter=r.traderFor(holder);
        bool buy=total%2!=0;
        Token input=buy?usd:base;
        Token output=buy?base:usd;
        SwapIntent memory intent=SwapIntent(holder,adapter,holder,address(v),address(input),address(output),buy,Q,
            buy?uint128(40007):Q+7,buy?Q:30000,50,7,r.nonces(holder),v.nonces(adapter),
            uint64(block.timestamp),uint64(block.timestamp+300));
        input.mint(holder,intent.maxIn);
        vm.prank(holder);
        input.approve(adapter,intent.maxIn);
        bytes32 digest=r.digest(intent);
        bytes memory signature=sign(key,digest);
        prepare(buy,Q);
        o.trader=adapter;o.nonce=intent.marketNonce;
        o.deadline=uint64(block.timestamp+18);o.minOut=intent.minOut;o.maxIn=intent.maxIn-7;
        seal();
        uint256 a=input.balanceOf(holder);
        uint256 b=output.balanceOf(holder);
        uint256 rev=v.revision();
        uint256 seq=h.sequence();
        uint256 paid=input.balanceOf(address(this));
        uint8 mode=action%8;
        if(mode==1){
            vm.prank(holder);r.cancel(intent.nonce);cancelled[holder]++;
        }else if(mode==2) sig[3]=sig[0];
        else if(mode==3) intent.receiver=vm.addr(second?91:92);
        else if(mode==4) vm.warp(block.timestamp+301);
        else if(mode==5) {
            intent.maxPoolFee=0;
            signature=sign(key,r.digest(intent));
        }else if(mode==6) o.maxIn++;
        bool expected=mode==0||mode==7;
        (bool ok,)=address(r).call(abi.encodeCall(r.execute,(intent,signature,o,p,m,sig)));
        require(ok==expected,"unexpected result");
        if(ok){
            require(!consumed[digest]&&a-input.balanceOf(holder)<=intent.maxIn);
            require(output.balanceOf(holder)-b>=intent.minOut&&input.balanceOf(address(this))==paid+7);
            (,,,uint128 fees)=v.ledger(address(usd));
            require(fees-expectedFees<=intent.maxPoolFee&&seq+1==h.sequence());
            expectedFees=fees;
            total++;completed[holder]++;consumed[digest]=true;
            require(input.allowance(holder,adapter)==0);
            (ok,)=address(r).call(abi.encodeCall(r.execute,(intent,signature,o,p,m,sig)));
            require(!ok);
        }else{
            require(a==input.balanceOf(holder)&&b==output.balanceOf(holder)&&input.balanceOf(address(this))==paid);
            require(v.revision()==rev&&h.sequence()==seq&&input.allowance(holder,adapter)==intent.maxIn);
        }
    }

    function invariant_conservationAndIsolation() public view {
        solvent();
        require(h.sequence()==1+total&&v.dailyVolume()<=total*Q);
        (,,,uint128 fees)=v.ledger(address(usd));
        require(fees==expectedFees);
        for(uint256 k=91;k<=92;k++){
            address owner=users[k-91];
            address traderAccount=r.traderFor(owner);
            require(v.nonces(traderAccount)==completed[owner]);
            require(r.nonces(owner)==completed[owner]+cancelled[owner]);
            require(base.balanceOf(traderAccount)==0&&usd.balanceOf(traderAccount)==0);
            require(base.allowance(traderAccount,address(v))==0&&usd.allowance(traderAccount,address(v))==0);
        }
    }
}
