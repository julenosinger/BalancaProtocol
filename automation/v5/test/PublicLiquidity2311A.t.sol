// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {LiquidityFixture2311, LPToken2311} from "./PublicLiquidity2311.t.sol";
import {Token, ArbFixture} from "./Atomic.t.sol";
import {AtomicAMM} from "../src/AtomicAMM.sol";
import {AtomicMandate} from "../src/AtomicMandate.sol";
import {IReserve} from "../src/generated/PositionCore.sol";
import {PublicLiquidity2311 as L} from "../src/PublicLiquidity2311.sol";
import {PublicLiquidity2311A as NewLP, OpeningReview2311A as Review} from "../src/PublicLiquidity2311A.sol";

abstract contract Fixture2311A is LiquidityFixture2311 {
    NewLP marketLP;
    Review review;

    function _create(string memory name, bytes memory args) private returns (address a) {
        bytes memory code = abi.encodePacked(vm.getCode(name),args);
        require(code.length <= 49_152,"init code");
        uint256 beforeGas = gasleft();
        assembly ("memory-safe") { a := create(0,add(code,32),mload(code)) }
        require(a.code.length != 0 && a.code.length <= 24_576,"deployment");
        emit DeploymentMeasurement(name,beforeGas-gasleft(),a.code.length);
    }

    function setUp() public override { _createMarket(false); }

    function _createMarket(bool mainnet) internal {
        vm.chainId(mainnet ? 99901 : 99801);
        vm.warp(block.timestamp + 1_000_000);
        vm.etch(address(100),type(ArbFixture).runtimeCode);
        ArbFixture(address(100)).change(parent);
        base = Token(mainnet ? 0xbA876237B0F021A6c6D852d6c26E107997cC5E81 : 0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234);
        usd = Token(mainnet ? 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65 : 0x7D29d8047B905000459c0E80c34a26CeedcB47b2);
        vm.etch(address(base),address(new LPToken2311(18)).code);
        vm.etch(address(usd),address(new LPToken2311(6)).code);
        marketLP = NewLP(_create("PublicLiquidity2311A.sol:PublicLiquidity2311A",
            abi.encode(address(base),address(usd),guardian,vm.addr(1),vm.addr(2),
                       vm.addr(3),vm.addr(4),address(0xDEDA),uint128(100e6))));
        lp = marketLP;
        review = marketLP.review();
        require(address(review).code.length > 0 && address(review).code.length <= 24_576);
        v = AtomicAMM(_create("AtomicAMM.sol:AtomicAMM",abi.encode(
            address(base),address(usd),address(lp),guardian,vm.addr(3),vm.addr(4),uint128(4e16),uint128(5e15))));
        proof = v.proofs();
        h = AtomicMandate(_create("AtomicMandate.sol:AtomicMandate",
            abi.encode(IReserve(address(v)),address(0xDEDA),vm.addr(2))));
        lp.activate(v,h);
        require(v.treasury() == address(lp) && v.recoveryAdmin() != address(review));
        require(v.maxGrossExposure() == 5e16 && v.maxInventory() == 5e16 && h.maxResidual() == 5e16);
        address[3] memory users = [alice,bob,trader];
        for (uint256 i; i < users.length; i++) {
            base.mint(users[i],1 ether);
            usd.mint(users[i],100e6);
        }
    }

    function _opening(uint128 price) internal {
        _prepare(false,0);
        o.trader = address(lp);
        o.nonce = v.nonces(address(lp));
        o.minOut = 0;
        m.price = m.feed.oracle = m.feed.mark = price;
        seal();
    }

    function _prime(uint128 price) internal {
        _opening(price);
        marketLP.prime(o,p,m,sig);
        require(lp.bootstrapPrice() == price && marketLP.openingRevision() == v.revision());
    }

    function _invalid() internal {
        uint256 version = v.revision();
        vm.expectRevert();
        marketLP.prime(o,p,m,sig);
        require(v.revision() == version && lp.bootstrapPrice() == 0);
    }
}

contract Opening2311ATest is Fixture2311A {
    function testCheckpointsCannotOpenAndOldPricesCannotReopen() public {
        _fresh();
        _allow(alice,1e15,80_000);
        _rejectCall(alice,abi.encodeCall(L.join,(1e15,80_000,1,v.revision(),block.timestamp)));
        _prime(65e6);
        vm.warp(marketLP.validThrough() + 1);
        require(lp.bootstrapPrice() == 0);
        _rejectCall(alice,abi.encodeCall(L.join,(1e15,80_000,1,v.revision(),block.timestamp)));
        _prime(70e6);
        _add(alice,1e15,70_000);
        require(lp.bootstrapPrice() == 0 && v.available(address(usd)) == 70_000);
        _wait();
        _redeem(alice,1e15);
        _fresh();
        require(lp.bootstrapPrice() == 0);
        _prime(80e6);
        _add(bob,1e15,80_000);
        require(v.available(address(usd)) == 80_000);
    }

    function testOpeningRequiresAllFourIdentitiesAndCurrentConsistentInputs() public {
        _opening(65e6);
        sig[3] = sig[2];
        _invalid();
        _opening(65e6);
        sig[0] = sig[1];
        _invalid();
        _opening(101e6);
        _invalid();
        _opening(65e6);
        m.feed.mark = 70e6;
        seal();
        _invalid();
        _opening(65e6);
        p.read.freeMargin = 10e6 - 1;
        seal();
        _invalid();
        _opening(65e6);
        vm.warp(block.timestamp + 15);
        _invalid();
        _prime(65e6);
        _fresh();
        require(lp.bootstrapPrice() == 0);
    }

    function testMainnetIdsDirectWalletSwapLPRevenuePartialAndFullExit() public {
        _createMarket(true);
        _prime(65e6);
        uint256 a = _add(alice,6e15,390_000);
        uint256 b = _add(bob,4e15,260_000);
        uint256 beforeUSD = usd.balanceOf(trader);
        uint256 beforeBase = base.balanceOf(trader);
        vm.prank(trader);
        usd.approve(address(v),100_000);
        _prepare(true,Q);
        o.maxIn = 100_000;
        o.minOut = Q;
        seal();
        execute();
        uint256 fee = lp.totalFees();
        require(fee > 0 && _earned(alice) > _earned(bob) && _earned(bob) > 0);
        require(v.available(address(base)) == a + b - Q && base.balanceOf(trader) == beforeBase + Q);
        require(beforeUSD - usd.balanceOf(trader) == v.available(address(usd)) + fee - 650_000);
        vm.prank(trader);
        base.approve(address(v),Q);
        _swap(false);
        require(v.available(address(base)) == a+b && base.balanceOf(trader) == beforeBase);
        require(lp.totalFees() > fee && v.nonces(trader) == 2);
        _wait();
        require(_redeem(alice,a/2) > 0);
        require(_redeem(bob,b) > 0);
        require(_redeem(alice,a/2) == 0);
        require(lp.supply() == 0 && lp.providers() == 0 && v.available(address(base)) == 0);
        require(v.available(address(usd)) == 0 && usd.balanceOf(address(v)) == lp.totalFees()-lp.paidFees());
        require(lp.totalFees() - lp.paidFees() <= 2);
        solvent();
    }

    function testPausedStaleIndependentExitWaitsForActualCoverage() public {
        _prime(65e6);
        _add(alice,2e15,130_000);
        _add(bob,2e15,130_000);
        vm.prank(guardian);
        v.pause();
        _wait();
        LPToken2311(address(usd)).burn(address(v),1);
        _rejectCall(alice,abi.encodeCall(L.exit,(2e15,0,0,v.revision(),block.timestamp)));
        require(lp.sharesOf(bob) == 2e15 && v.paused());
        usd.mint(address(v),1);
        _redeem(bob,2e15);
        _redeem(alice,2e15);
        require(v.paused() && lp.supply() == 0);
    }
}

contract SignerRecovery2311ATest is Fixture2311A {
    function _endorse(uint8 slot,address next,uint64 deadline,uint256 key1,uint256 key2)
        internal returns (bytes[2] memory votes)
    {
        bytes32 d = review.digest(slot,next,deadline);
        votes[0] = sign(key1,d);
        votes[1] = sign(key2,d);
    }

    function testGuardianCannotRotateAloneOrUseCompromisedSigner() public {
        vm.prank(guardian);
        v.pause();
        uint64 deadline = uint64(block.timestamp + 60);
        address next = vm.addr(9);
        bytes[2] memory votes = _endorse(0,next,deadline,1,2);
        vm.expectRevert();
        vm.prank(guardian);
        review.schedule(0,next,deadline,votes);
        votes = _endorse(0,next,deadline,2,2);
        vm.expectRevert();
        vm.prank(guardian);
        review.schedule(0,next,deadline,votes);
        votes = _endorse(0,next,deadline,2,3);
        vm.expectRevert();
        review.schedule(0,next,deadline,votes);
        vm.prank(guardian);
        review.schedule(0,next,deadline,votes);
        vm.prank(guardian);
        review.cancel();
        vm.expectRevert();
        vm.prank(guardian);
        review.schedule(0,next,deadline,votes);
        vm.expectRevert();
        marketLP.replaceSigner(0,next);
    }

    function testRecoveryLeavesFundsAndPauseIntactAndInvalidatesOldProofs() public {
        _prime(65e6);
        _add(alice,2e15,130_000);
        vm.prank(guardian);
        v.pause();
        uint64 deadline = uint64(block.timestamp + 60);
        address next = vm.addr(9);
        bytes[2] memory votes = _endorse(0,next,deadline,2,4);
        vm.prank(guardian);
        review.schedule(0,next,deadline,votes);
        vm.expectRevert();
        review.applyReplacement();
        (, , uint64 ready, ) = review.pending();
        vm.warp(ready);
        // A new call frame reads the post-warp timestamp for exit and proof
        // deadlines. via-IR may reuse TIMESTAMP within the original frame.
        this.finishRecovery(next);
    }

    function finishRecovery(address next) external {
        require(msg.sender == address(this));
        review.applyReplacement();
        require(v.paused() && h.witness() == next && lp.witness() == next && !h.marginFresh());
        require(v.treasury() == address(lp) && h.operator() == address(0) && v.proposedTreasury() == address(0));
        _redeem(alice,2e15);
        require(v.paused() && lp.supply() == 0);
        vm.prank(guardian);
        lp.resume();
        _opening(65e6);
        _invalid();
    }
}

contract ImmediateLiquidity2311ATest is Fixture2311A {
    function _immediate(address user) private view {
        (,,,,,,,,,uint256 unlockedAt) = lp.position(user);
        require(lp.HOLD() == 0 && unlockedAt == 0, "unexpected delay");
    }

    function testSameBlockAddTopUpPartialAndFullRedemption() public {
        _prime(65e6);
        uint256 height = block.number;
        uint256 stamp = block.timestamp;
        uint256 x = base.balanceOf(alice);
        uint256 y = usd.balanceOf(alice);
        uint256 n = _add(alice,2e15,130_000);
        _immediate(alice);
        n += _add(alice,2e15,130_000);
        _immediate(alice);
        require(lp.providers() == 1 && lp.sharesOf(alice) == n);
        require(_redeem(alice,n/4) == 0 && lp.sharesOf(alice) == n*3/4);
        _immediate(alice);
        require(_redeem(alice,n*3/4) == 0);
        require(lp.supply() == 0 && lp.providers() == 0);
        require(base.balanceOf(alice) == x && usd.balanceOf(alice) == y);
        require(block.number == height && block.timestamp == stamp);
        solvent();
    }

    function testProofOutageAndPauseDoNotTrapOrRequireIndividualMargin() public {
        _prime(65e6);
        uint256 a = _add(alice,4e15,260_000);
        address newcomer = address(0x1234567);
        base.mint(newcomer,3e15);
        usd.mint(newcomer,195_000);
        uint256 n = _add(newcomer,3e15,195_000);
        vm.prank(h.witness());
        h.invalidatePosition();
        vm.prank(guardian);
        v.pause();
        uint256 height = block.number;
        uint256 stamp = block.timestamp;
        require(!h.marginFresh() && v.paused());
        (,,,,,,,,bool canJoin,bool canExit) = lp.state();
        require(!canJoin && canExit);
        _allow(bob,1e15,65_000);
        _rejectCall(bob,abi.encodeCall(L.join,(1e15,65_000,1,v.revision(),block.timestamp)));
        require(v.paused() && !h.marginFresh());
        _immediate(newcomer);
        _redeem(newcomer,n/3);
        require(v.paused() && lp.sharesOf(alice) == a);
        _redeem(alice,a);
        _redeem(newcomer,n-n/3);
        require(block.number == height && block.timestamp == stamp);
        require(base.balanceOf(newcomer) == 3e15 && usd.balanceOf(newcomer) == 195_000);
        require(v.paused() && lp.supply() == 0 && !h.marginFresh());
        solvent();
    }

    function testNoHistoricalFeesForInstantEntrantsOrReentrants() public {
        _prime(65e6);
        uint256 a = _add(alice,6e15,390_000);
        vm.prank(trader);
        usd.approve(address(v),100e6);
        _swap(true);
        uint256 height = block.number;
        uint256 stamp = block.timestamp;
        uint256 revenue = lp.totalFees();
        uint256 earned = _earned(alice);
        require(earned > 0 && earned <= revenue);
        uint256 b = _add(bob,2e15,200_000);
        require(_earned(alice) == earned && _earned(bob) == 0);
        require(_redeem(bob,b) == 0 && lp.paidFees() == 0);
        require(_earned(alice) == earned && lp.totalFees() == revenue);
        b = _add(bob,2e15,200_000);
        require(_earned(bob) == 0);
        require(_redeem(alice,a/2) == earned);
        require(_redeem(alice,a-a/2) == 0 && _earned(bob) == 0);
        require(_redeem(bob,b) == 0 && lp.paidFees() == earned);
        require(lp.supply() == 0 && lp.totalFees() == revenue && usd.balanceOf(address(v)) == revenue-earned);
        require(block.number == height && block.timestamp == stamp);
        _prime(65e6);
        b = _add(bob,2e15,130_000);
        require(_earned(bob) == 0 && _redeem(bob,b) == 0);
        require(lp.paidFees() == earned && lp.totalFees() == revenue);
        solvent();
    }

    function testFeesUseCurrentSupplyAndPartialBurnPaysOnce() public {
        _prime(65e6);
        uint256 a = _add(alice,6e15,390_000);
        vm.prank(trader);
        usd.approve(address(v),100e6);
        vm.prank(trader);
        base.approve(address(v),Q);
        _swap(true);
        uint256 prior = _earned(alice);
        uint256 first = lp.totalFees();
        uint256 b = _add(bob,2e15,200_000);
        _swap(false);
        uint256 increase = lp.totalFees() - first;
        uint256 credit = _earned(bob);
        require(credit > 0 && credit <= increase*b/(a+b));
        require(_earned(alice) > prior && _earned(alice) + credit <= lp.totalFees());
        require(_redeem(bob,b/2) == credit && _earned(bob) == 0);
        require(_redeem(bob,b-b/2) == 0);
        require(_redeem(alice,a) > prior);
        require(lp.supply() == 0 && lp.paidFees() <= lp.totalFees());
        solvent();
    }

}

contract ImmediateLiquiditySafety2311ATest is Fixture2311A {
    function testNoCrossOwnerSpendOrCallbackOrPartialUnpause() public {
        _prime(65e6);
        uint256 n = _add(alice,4e15,260_000);
        _rejectCall(bob,abi.encodeCall(L.exit,(n,0,0,v.revision(),block.timestamp)));
        _rejectCall(alice,abi.encodeCall(L.exit,(n+1,0,0,v.revision(),block.timestamp)));
        _rejectCall(alice,abi.encodeCall(L.exit,(n,4e15+1,0,v.revision(),block.timestamp)));
        _allow(bob,1e15,65_000);
        LPToken2311(address(usd)).configure(1,lp);
        _rejectCall(bob,abi.encodeCall(L.join,(1e15,65_000,1,v.revision(),block.timestamp)));
        require(!v.paused() && lp.supply() == n && v.available(address(base)) == 4e15);
        LPToken2311(address(usd)).configure(3,lp);
        uint256 b = _add(bob,1e15,65_000);
        require(LPToken2311(address(usd)).rejected() && !v.paused());
        vm.prank(guardian);
        v.pause();
        _rejectCall(bob,abi.encodeCall(L.exit,(b,1e15+1,0,v.revision(),block.timestamp)));
        require(v.paused());
        _redeem(bob,b);
        _redeem(alice,n);
        require(v.paused() && lp.providers() == 0);
        solvent();
    }

    function testFuzzImmediatePartialExitNeverConsumesOtherPrincipal(uint64 seed) public {
        _prime(65e6);
        uint256 a = _add(alice,4e15,260_000);
        uint256 b = _add(bob,2e15,130_000);
        uint256 partialShares = 1 + uint256(seed) % (a-1);
        _redeem(alice,partialShares);
        (uint256 x,uint256 y,uint256 fee) = lp.previewExit(bob,b);
        require(x >= 2e15 && y >= 130_000 && fee == 0);
        _redeem(alice,a-partialShares);
        _redeem(bob,b);
        require(lp.supply() == 0 && lp.providers() == 0);
        solvent();
    }
}
