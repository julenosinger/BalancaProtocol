// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AtomicBase} from "./Atomic.t.sol";

contract PilotTest is AtomicBase {
    function emptyPilot() internal {
        v.withdraw(address(base), 4e15, false);
        v.withdraw(address(usd), 5e6, false);
        v.pause();
        prepare(true, 0);
        o.trader = address(this);
        o.minOut = 0;
        o.maxIn = 0;
        p.info.freeMargin = 0;
        p.read.freeMargin = 0;
        seal();
    }

    function testPausedOneShotNeverCreditsRisk() public {
        emptyPilot();
        bytes32 beforeState = state();
        bytes32 digest = v.recordPilot(o, p, m, sig);
        require(digest != 0 && digest == v.pilotDigest() && v.paused());
        require(beforeState == state() && v.nonces(address(this)) == 0 && !h.marginFresh());
        vm.expectRevert("pilot closed");
        v.recordPilot(o, p, m, sig);
    }

    function testPilotRejectsDonation() public {
        emptyPilot();
        usd.transfer(address(v), 1);
        vm.expectRevert("pilot capital");
        v.recordPilot(o, p, m, sig);
    }

    function testFuzzIsolatedSurplusNeverCreditsReserve(uint96 extra) public {
        emptyPilot();
        uint256 amount = uint256(extra) + 1;
        base.mint(address(v), amount);
        usd.transfer(address(v), 1);
        uint256 nonce = v.nonces(address(this));
        bytes32 digest = v.recordIsolatedPilot(o, p, m, sig);
        (uint256 actual, uint256 tracked) = v.reconcile(address(base));
        require(digest != 0 && actual == amount && tracked == 0);
        require(v.available(address(usd)) == 0 && v.economicExposure() == 0);
        require(v.paused() && v.nonces(address(this)) == nonce);
        vm.expectRevert("pilot closed");
        v.recordPilot(o, p, m, sig);
    }

    function testIsolatedRejectsTrackedCapital() public {
        v.pause();
        prepare(true, 0);
        o.trader = address(this);
        o.maxIn = 0;
        o.minOut = 0;
        vm.expectRevert("pilot capital");
        v.recordIsolatedPilot(o, p, m, sig);
    }

    function testIsolatedOnlyTreasury() public {
        emptyPilot();
        vm.prank(trader);
        vm.expectRevert();
        v.recordIsolatedPilot(o, p, m, sig);
    }

    function testPilotForbidsRelayer() public {
        emptyPilot();
        vm.prank(trader);
        vm.expectRevert();
        v.recordPilot(o, p, m, sig);
    }

    function testPilotNoOperator() public {
        emptyPilot();
        h.configure(trader, uint64(block.timestamp + 60), Q);
        vm.expectRevert("pilot state");
        v.recordPilot(o, p, m, sig);
    }

    function testOperatorRoundTripKillsOrder() public {
        seal();
        h.configure(trader, uint64(block.timestamp + 60), Q);
        h.configure(address(0), 0, 0);
        reject("version");
    }

    function testCannotSignInOldEpoch() public {
        v.pause();
        v.setSources(vm.addr(8), vm.addr(9));
        v.resume();
        prepare(true, Q);
        vm.expectRevert("epoch");
        proof.positionScope(o, p);
    }

    function testPilotRejectsDivergenceEvenWithSignatures() public {
        emptyPilot();
        m.feed.oracle = 110e6;
        m.price = 110e6;
        seal();
        vm.expectRevert("divergence");
        v.recordPilot(o, p, m, sig);
        require(v.pilotDigest() == 0);
    }

    function testPilotRequiresDepth() public {
        emptyPilot();
        m.feed.depth = 1;
        seal();
        vm.expectRevert("pilot market");
        v.recordPilot(o, p, m, sig);
    }

    function testPilotRejectsOldPair() public {
        emptyPilot();
        vm.warp(block.timestamp + 14);
        vm.expectRevert("pilot expired");
        v.recordPilot(o, p, m, sig);
    }

    function testPilotDuplicateSigner() public {
        emptyPilot();
        sig[3] = sig[2];
        vm.expectRevert("price signature");
        v.recordPilot(o, p, m, sig);
    }

    function testPilotRequiresFlatAccount() public {
        emptyPilot();
        p.read.size = -1;
        seal();
        vm.expectRevert("pilot pair");
        v.recordPilot(o, p, m, sig);
    }

    function testGrossIncludesExternalLeg() public {
        v.pause();
        v.setLimits(0, 1e18, 1e18, 1e18, 1e17);
        h.setRisk(1e18, 2e18, margin, 1e17);
        v.resume();
        prepare(false, Q);
        p.info.size = -1e18;
        p.read.size = -1e18;
        seal();
        reject("gross");
    }
}
