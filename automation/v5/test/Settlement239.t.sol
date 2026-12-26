// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AtomicBase, Token} from "./Atomic.t.sol";
import {SwapIntent, IntentSettlement239 as Router, Trader239} from "../src/IntentSettlement239.sol";

contract Settlement239Test is AtomicBase {
    Router r;
    SwapIntent i;
    bytes consent;
    Token input;
    Token output;
    address holder;
    uint256 key;
    uint128 constant REWARD = 7;

    function setUp() public override {
        super.setUp();
        r = new Router(v);
    }

    function authorize(bool buy, uint64 wait, uint256 who) internal {
        key = who;
        holder = vm.addr(who);
        address traderAddress = r.traderFor(holder);
        input = buy ? usd : base;
        output = buy ? base : usd;
        i = SwapIntent(holder,traderAddress,holder,address(v),address(input),address(output),buy,Q,
            (buy ? uint128(40000) : Q) + REWARD,buy ? Q : 30000,50,REWARD,r.nonces(holder),
            v.nonces(traderAddress),uint64(block.timestamp),uint64(block.timestamp+300));
        input.mint(holder,i.maxIn);
        vm.prank(holder);
        input.approve(i.trader,i.maxIn);
        vm.warp(block.timestamp + wait);
        consent = sign(key,r.digest(i));
        r.validate(i,consent);
        refresh();
    }

    function refresh() internal {
        prepare(i.buy,Q);
        o.trader = i.trader;
        o.nonce = v.nonces(o.trader);
        o.deadline = uint64(block.timestamp + 18);
        o.maxIn = i.maxIn - i.executorFee;
        o.minOut = i.minOut;
        seal();
    }

    function runOrder() internal {
        r.execute(i,consent,o,p,m,sig);
    }

    function settle(bool buy,uint64 wait,uint256 who) internal {
        authorize(buy,wait,who);
        address relayer = address(0xFEED);
        uint256 before = input.balanceOf(holder);
        uint256 afterMin = output.balanceOf(holder) + i.minOut;
        uint256 reward = input.balanceOf(relayer);
        uint256 seq = h.sequence();
        vm.prank(relayer);
        runOrder();
        require(input.balanceOf(holder) >= before - i.maxIn && output.balanceOf(holder) >= afterMin);
        require(input.balanceOf(relayer) == reward + REWARD && input.allowance(holder,i.trader) == 0);
        require(input.allowance(i.trader,address(v)) == 0 && h.sequence() == seq + 1);
        require(input.balanceOf(i.trader) == 0 && output.balanceOf(i.trader) == 0);
        require(r.nonces(holder) == i.nonce + 1 && v.nonces(i.trader) == i.marketNonce + 1);
        vm.expectRevert(bytes("nonce"));
        runOrder();
        solvent();
    }

    function testWait5() public { settle(false,5,90); settle(true,5,91); }
    function testWait15() public { settle(false,15,90); settle(true,15,90); }
    function testWait30() public { settle(false,30,90); settle(true,30,91); }
    function testWait60() public { settle(false,60,90); settle(true,60,90); }
    function testWait120() public { settle(false,120,90); settle(true,120,91); }

    function testFuzzAuthorization(uint64 wait, bool buy, uint32 who) public {
        settle(buy,5 + wait % 116,uint256(who) + 90);
    }

    function untouched() internal view {
        require(r.nonces(holder) == 0 && v.nonces(i.trader) == 0 && i.trader.code.length == 0);
        require(h.sequence() == 1 && input.balanceOf(holder) == i.maxIn && output.balanceOf(holder) == 0);
        require(input.allowance(holder,i.trader) == i.maxIn && input.balanceOf(i.trader) == 0);
        solvent();
    }

    function testCancelFirst() public {
        authorize(false,15,90);
        r.cancel(0);
        vm.prank(holder);
        r.cancel(0);
        vm.expectRevert(bytes("nonce"));
        runOrder();
        require(r.nonces(holder) == 1 && v.nonces(i.trader) == 0 && i.trader.code.length == 0);
    }

    function testExecuteFirst() public {
        settle(false,15,90);
        vm.prank(holder);
        vm.expectRevert(bytes("nonce"));
        r.cancel(0);
    }

    function testWrongContractAndNetwork() public {
        authorize(true,60,90);
        Router other = new Router(v);
        vm.expectRevert(bytes("parties"));
        other.execute(i,consent,o,p,m,sig);
        vm.chainId(99901);
        vm.expectRevert(bytes("consent"));
        runOrder();
        vm.chainId(99801);
        untouched();
    }

    function testForgery() public {
        authorize(true,15,90);
        i.receiver = address(1);
        vm.expectRevert(bytes("parties"));
        runOrder();
        i.receiver = holder;
        i.executorFee++;
        vm.expectRevert(bytes("consent"));
        runOrder();
        i.executorFee--;
        i.maxIn++;
        vm.expectRevert(bytes("consent"));
        runOrder();
        i.maxIn--;
        i.tokenOut = address(1);
        vm.expectRevert(bytes("pair"));
        runOrder();
        i.tokenOut = address(output);
        o.trader = holder;
        vm.expectRevert(bytes("order"));
        runOrder();
        untouched();
    }

    function testCancellationCannotBeReplacedByExpiredOrder() public {
        authorize(true,120,90);
        vm.warp(i.expires);
        vm.expectRevert(bytes("expiry"));
        runOrder();
        untouched();
    }

    function testProofTimeoutAndRecovery() public {
        authorize(false,120,90);
        vm.warp(block.timestamp+16);
        vm.expectRevert(bytes("freshness"));
        runOrder();
        untouched();
        refresh();
        runOrder();
        require(r.nonces(holder)==1);
        solvent();
    }

    function testAdverseMovement() public {
        authorize(true,5,90);
        o.maxIn++;
        seal();
        vm.expectRevert(bytes("order"));
        runOrder();
        untouched();
        o.maxIn -= 100;
        seal();
        runOrder();
        require(input.balanceOf(holder)>0);
    }

    function testMinOut() public {
        authorize(false,5,90);
        o.minOut--;
        seal();
        vm.expectRevert(bytes("order"));
        runOrder();
        untouched();
    }

    function testBadQuorum() public {
        authorize(false,5,90);
        sig[2] = sig[3];
        vm.expectRevert();
        runOrder();
        untouched();
    }

    function testFeeLimitRevertsPoolAndMandate() public {
        authorize(false,5,90);
        i.maxPoolFee = 0;
        consent = sign(key,r.digest(i));
        vm.expectRevert(bytes("limits"));
        runOrder();
        untouched();
        require(!v.usedBook(m.book));
    }

    function testCannotCallCloneDirectly() public {
        settle(false,30,90);
        vm.expectRevert(bytes("factory"));
        Trader239(i.trader).fill(i,address(this),o,p,m,sig);
    }

    function testDifferentOwner() public {
        authorize(true,30,90);
        consent = sign(91,r.digest(i));
        vm.expectRevert(bytes("consent"));
        runOrder();
        untouched();
    }

    function testDustPreservedAndNoSecondApproval() public {
        authorize(true,5,90);
        vm.prank(holder);
        input.approve(i.trader,i.maxIn+3);
        input.mint(i.trader,11);
        output.mint(i.trader,13);
        runOrder();
        require(input.balanceOf(i.trader)==11 && output.balanceOf(i.trader)==13);
        require(input.allowance(holder,i.trader)==3 && input.allowance(i.trader,address(v))==0);
    }

    function testTransferRevert() public {
        authorize(true,15,90);
        output.blockOutput();
        vm.expectRevert();
        runOrder();
        untouched();
    }

    function testPriorAmmApprovalIsDistinct() public {
        authorize(true,60,90);
        vm.prank(holder);
        input.approve(i.trader,0);
        vm.prank(holder);
        input.approve(address(v),i.maxIn);
        vm.expectRevert(bytes("funding"));
        runOrder();
        require(input.allowance(holder,address(v))==i.maxIn);
    }
}
