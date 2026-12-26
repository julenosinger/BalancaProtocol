// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AtomicBase} from "./Atomic.t.sol";
import {IntentSettlement239 as Router, Trader239, SwapIntent} from "../src/IntentSettlement239.sol";

contract Activation239Test is AtomicBase {
    Router r;
    SwapIntent i;
    address account;
    bytes consent;

    function setUp() public override {
        super.setUp();
        r = new Router(v);
        account = vm.addr(321);
        i = SwapIntent(account,r.traderFor(account),account,address(v),address(base),address(usd),
            false,Q,Q+3,30000,50,3,0,0,uint64(block.timestamp),uint64(block.timestamp+300));
        consent = sign(321,r.digest(i));
        base.mint(account,Q+3);
        vm.prank(account);
        base.approve(i.trader,i.maxIn);
        prepare(false,Q);
        o.trader = i.trader;
        o.nonce = 0;
        o.deadline = uint64(block.timestamp + 18);
        o.maxIn = Q;
        o.minOut = i.minOut;
        seal();
    }
    function fill() private { r.execute(i,consent,o,p,m,sig); }
    function unchanged() private view {
        require(r.nonces(account)==0 && v.nonces(i.trader)==0 && h.sequence()==1);
        require(i.trader.code.length==0 && base.balanceOf(account)==Q+3 && usd.balanceOf(account)==0);
        require(base.allowance(account,i.trader)==Q+3);
        solvent();
    }
    function testReleaseIdentityAndCloneCode() public {
        address impl = r.implementation();
        require(Trader239(impl).factory()==address(r) && Trader239(impl).pool()==v && r.pool()==v);
        fill();
        require(i.trader.codehash == keccak256(abi.encodePacked(hex"363d3d373d3d3d363d73",impl,hex"5af43d82803e903d91602b57fd5bf3")));
        require(Trader239(i.trader).factory()==address(r) && Trader239(i.trader).pool()==v);
        require(base.balanceOf(address(r))==0 && usd.balanceOf(address(r))==0);
        solvent();
    }
    function testExecutorCannotTakePayoutAsHolder() public {
        vm.prank(account);
        vm.expectRevert(bytes("executor"));
        fill();
        unchanged();
    }
    function testOverlongAndFutureTermsRejectedEvenWhenSigned() public {
        i.expires = uint64(block.timestamp+601);
        consent = sign(321,r.digest(i));
        vm.expectRevert(bytes("expiry"));
        fill();
        i.validAfter++;
        consent = sign(321,r.digest(i));
        vm.expectRevert(bytes("expiry"));
        fill();
        unchanged();
    }
    function testOldObservationAfterConsentRejected() public {
        i.validAfter = p.info.observedAt + 1;
        require(p.info.observedAt < i.validAfter && i.validAfter <= block.timestamp);
        consent = sign(321,r.digest(i));
        vm.expectRevert(bytes("freshness"));
        fill();
        unchanged();
    }
    function testProofOrderCannotOutliveConsent() public {
        i.expires=o.deadline-1;
        consent=sign(321,r.digest(i));
        vm.expectRevert(bytes("order"));
        fill();
        unchanged();
    }
    function testBadSignerAfterCloneCreationRestoresAllowance() public {
        for(uint256 j=0;j<4;j++){
            bytes memory original=sig[j];
            sig[j]=sig[(j+1)%4];
            vm.expectRevert();
            fill();
            unchanged();
            sig[j]=original;
        }
        fill();
        require(r.nonces(account)==1 && v.nonces(i.trader)==1);
        solvent();
    }
    function testRevocationBeforeInclusionRejectsWithoutConsumption() public {
        r.validate(i,consent);
        vm.prank(account);
        base.approve(i.trader,0);
        vm.expectRevert(bytes("funding"));
        fill();
        require(base.allowance(account,i.trader)==0 && r.nonces(account)==0 && h.sequence()==1);
        require(base.balanceOf(account)==Q+3 && i.trader.code.length==0);
        solvent();
    }
}
