// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IntentRouter238 as Router} from "./IntentRouter238.sol";
import {AtomicBase, Token} from "./Atomic.t.sol";

contract LateExecution238Test is AtomicBase {
    event log_named_bytes(string name, bytes value);
    Router r;
    Router.Intent terms;
    bytes consent;
    Token input;
    Token output;
    address holder;

    function review(uint256 key, bool buy, uint64 delay) private {
        holder = vm.addr(key);
        r = new Router(holder, v);
        input = buy ? usd : base;
        output = buy ? base : usd;
        terms = Router.Intent(holder, holder, address(v), address(input), address(output),
            buy, Q, buy ? 40000 : Q, buy ? Q : 30000, 50, 0, uint64(block.timestamp + 180));
        input.mint(holder, terms.maxIn);
        vm.prank(holder);
        input.approve(address(r), terms.maxIn);
        bytes32 digest = r.digest(terms);
        vm.warp(block.timestamp + delay);
        consent = sign(key, digest);
        // Only after consent, sample fresh data and sign an order from the router.
        prepare(buy,Q);
        o.trader = address(r);
        o.nonce = v.nonces(address(r));
        o.deadline = uint64(block.timestamp + 18);
        o.maxIn = terms.maxIn;
        o.minOut = terms.minOut;
        seal();
        vm.warp(block.timestamp + 3);
    }

    function relay() private {
        r.execute(terms, consent, o, p, m, sig);
    }

    function settle(uint256 key, bool buy, uint64 delay) private {
        uint256 seq = h.sequence();
        review(key,buy,delay);
        vm.prank(address(0xA55));
        relay();
        require(r.next() == 1 && v.nonces(address(r)) == 1 && h.sequence() == seq + 1);
        require(output.balanceOf(holder) >= terms.minOut && output.balanceOf(address(0xA55)) == 0);
        require(input.balanceOf(address(r)) == 0 && output.balanceOf(address(r)) == 0);
        require(input.allowance(holder,address(r)) == 0 && input.allowance(address(r),address(v)) == 0);
        require(buy ? input.balanceOf(holder) > 0 : input.balanceOf(holder) == 0);
        vm.expectRevert(bytes("inactive"));
        relay();
        solvent();
    }
    function testBuyAfter5s() public { settle(91, true, 5); }
    function testSellAfter5s() public { settle(91, false, 5); }
    function testBuyAfter15s() public { settle(91, true, 15); }
    function testSellAfter15s() public { settle(91, false, 15); }
    function testBuyAfter30s() public { settle(91, true, 30); }
    function testSellAfter30s() public { settle(91, false, 30); }
    function testBuyAfter60s() public { settle(91, true, 60); }
    function testSellAfter60s() public { settle(91, false, 60); }
    function testBuyAfter120s() public { settle(91, true, 120); }
    function testSellAfter120s() public { settle(91, false, 120); }
    function testTwoIndependentTraders() public {
        settle(91, true, 60);
        settle(92, false, 120);
    }
    function testNonceCancellation() public {
        review(91,true,60);
        vm.expectRevert(bytes("cancel"));
        r.cancel(0);
        vm.prank(holder);
        r.cancel(0);
        vm.expectRevert(bytes("inactive"));
        relay();
    }
    function testBoundsAndReceiver() public {
        review(91,true,15);
        terms.receiver = address(this);
        vm.expectRevert(bytes("party"));
        relay();
        terms.receiver = holder;
        terms.tokenIn = address(base);
        vm.expectRevert(bytes("tokens"));
        relay();
        terms.tokenIn = address(usd);
        o.maxIn++;
        vm.expectRevert(bytes("bounds"));
        relay();
        o.maxIn--;
        o.minOut--;
        vm.expectRevert(bytes("bounds"));
        relay();
        o.minOut++;
        terms.expires++;
        vm.expectRevert(bytes("consent"));
        relay();
    }
    function testFeeRevertsAllTransfers() public {
        review(91,false,5);
        terms.maxFeeUSDC = 1;
        consent = sign(91,r.digest(terms));
        vm.expectRevert(bytes("settlement"));
        relay();
        unchanged();
    }
    function unchanged() private view {
        require(input.balanceOf(holder) == terms.maxIn && output.balanceOf(holder) == 0);
        require(input.allowance(holder,address(r)) == terms.maxIn);
        require(v.nonces(address(r)) == 0 && r.next() == 0 && h.sequence() == 1);
        solvent();
    }
    function testWrongNetwork() public {
        review(91,true,5);
        vm.chainId(99901);
        vm.expectRevert(bytes("consent"));
        relay();
        unchanged();
    }
    function testExpiredConsent() public {
        review(91,true,185);
        vm.expectRevert(bytes("inactive"));
        relay();
        unchanged();
    }
    function testLateRelayerCannotResurrectProof() public {
        review(91,true,60);
        vm.warp(block.timestamp+20);
        vm.expectRevert(bytes("deadline"));
        relay();
        unchanged();
    }
    function testInvalidVerifier() public {
        review(91,false,30);
        sig[3] = sig[2];
        vm.expectRevert();
        relay();
        unchanged();
    }
    function testNoStandingApproval() public {
        review(91,true,30);
        vm.prank(holder);
        input.approve(address(r), terms.maxIn + 1);
        vm.expectRevert(bytes("exact allowance"));
        relay();
    }
    function vector(bool buy) private {
        review(91,buy,120);
        bytes memory payload = abi.encode(block.chainid,address(r),terms,r.digest(terms),consent);
        relay();
        require(v.nonces(address(r)) == 1 && output.balanceOf(holder) >= terms.minOut);
        emit log_named_bytes(buy ? "typed-buy" : "typed-sell",payload);
        solvent();
    }
    function testTypedBuy() public { vector(true); }
    function testTypedSell() public { vector(false); }
    function testFavorableOrderAfterConsent() public {
        review(91,true,60);
        o.maxIn -= 100;
        seal();
        relay();
        require(input.balanceOf(holder) >= 100 && output.balanceOf(holder) >= terms.minOut);
        solvent();
    }
    function testAdversePriceRevertsAndRestoresAllowance() public {
        review(91,true,120);
        terms.maxIn = 30000;
        o.maxIn = terms.maxIn;
        consent = sign(91,r.digest(terms));
        vm.prank(holder);
        input.approve(address(r), terms.maxIn);
        seal();
        vm.expectRevert();
        relay();
        require(input.balanceOf(holder) == 40000 && input.allowance(holder,address(r)) == 30000 && r.next() == 0);
        require(v.nonces(address(r)) == 0 && h.sequence() == 1);
        solvent();
    }
    function testAnotherRouterCannotSpendConsent() public {
        review(91,false,120);
        Router other = new Router(holder,v);
        vm.prank(holder);
        input.approve(address(other),terms.maxIn);
        o.trader = address(other);
        seal();
        vm.expectRevert(bytes("consent"));
        other.execute(terms,consent,o,p,m,sig);
        require(other.next() == 0);
        unchanged();
    }
}
