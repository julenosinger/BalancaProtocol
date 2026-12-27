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
