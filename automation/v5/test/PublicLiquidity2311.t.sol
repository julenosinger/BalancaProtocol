// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AtomicBase, Token, ArbFixture, Vm} from "./Atomic.t.sol";
import {AtomicAMM} from "../src/AtomicAMM.sol";
import {AtomicMandate} from "../src/AtomicMandate.sol";
import {IReserve} from "../src/generated/PositionCore.sol";
import {PublicLiquidity2311 as L} from "../src/PublicLiquidity2311.sol";

// Deterministic fixtures for token failures. No fork, live signer or real precompile.
contract LPToken2311 is Token {
    uint8 public mode;
    L private hook;
    bool public rejected;

    constructor(uint8 d) Token(d) {}
    function configure(uint8 next,L pool) external { mode = next; hook = pool; }
    function burn(address user, uint256 amount) external { _burn(user, amount); }
    function transferFrom(address a, address b, uint256 amount) public override returns (bool) {
        if (mode == 1) return false;
        if (mode == 2) return super.transferFrom(a,b,amount - 1);
        if (mode == 3 && b == address(hook)) {
            try hook.join(1e15,70_000,1,hook.pool().revision(),block.timestamp) {
                revert("unexpected callback");
            } catch { rejected = true; }
        }
        return super.transferFrom(a,b,amount);
    }
}

abstract contract LiquidityFixture2311 is AtomicBase {
    address constant alice = address(0xA111);
    address constant bob = address(0xB222);
    address constant carol = address(0xC333);
    L lp;
    event DeploymentMeasurement(string action,uint256 gasUsed,uint256 runtimeBytes);

    function _deploy(string memory artifact,bytes memory args) private returns (address deployed) {
        bytes memory code = abi.encodePacked(vm.getCode(artifact), args);
        require(code.length <= 49_152, "init code");
        uint256 start = gasleft();
        assembly ("memory-safe") { deployed := create(0, add(code,32), mload(code)) }
        uint256 measured = start - gasleft();
        require(deployed.code.length > 0 && deployed.code.length <= 24_576, "deployment or size");
        emit DeploymentMeasurement(artifact,measured,deployed.code.length);
    }

    function setUp() public virtual override {
        _launch(false);
    }

    function _launch(bool mainnet) internal {
        vm.chainId(mainnet ? 99901 : 99801);
        vm.warp(block.timestamp + 1_000_000);
        vm.etch(address(100),type(ArbFixture).runtimeCode);
        ArbFixture(address(100)).change(parent);
        base = Token(mainnet ? 0xbA876237B0F021A6c6D852d6c26E107997cC5E81 : 0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234);
        usd = Token(mainnet ? 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65 : 0x7D29d8047B905000459c0E80c34a26CeedcB47b2);
        vm.etch(address(base),address(new LPToken2311(18)).code);
        vm.etch(address(usd),address(new LPToken2311(6)).code);
        lp = L(_deploy("PublicLiquidity2311.sol:PublicLiquidity2311",
           abi.encode(address(base),address(usd),guardian,vm.addr(1),vm.addr(2),
                      vm.addr(3),vm.addr(4),address(0xDEDA),uint128(70e6))));
        v = AtomicAMM(_deploy("AtomicAMM.sol:AtomicAMM",abi.encode(
           address(base),address(usd),address(lp),guardian,vm.addr(3),vm.addr(4),uint128(4e16),uint128(5e15))));
        proof = v.proofs();
        h = AtomicMandate(_deploy("AtomicMandate.sol:AtomicMandate",
           abi.encode(IReserve(address(v)),address(0xDEDA),vm.addr(2))));
        uint256 start = gasleft();
        lp.activate(v,h);
        uint256 gasUsed = start - gasleft();
        emit DeploymentMeasurement("activate",gasUsed,0);
        require(v.treasury() == address(lp) && h.operator() == address(0) && !v.paused());
        require(address(v.hedgeMandate()) == address(h) && address(h.vault()) == address(v));
        require(address(proof.vault()) == address(v) && v.minInventory() == 0);
        require(h.sequence() == 1 && v.economicExposure() == 0 && !h.marginFresh());
        _fresh();
        address[4] memory users = [alice,bob,carol,trader];
        for (uint256 i; i < users.length; i++) {
            base.mint(users[i],10 ether);
            usd.mint(users[i],1000e6);
        }
        vm.prank(trader);
        base.approve(address(v),type(uint256).max);
        vm.prank(trader);
        usd.approve(address(v),type(uint256).max);
    }

    function _prepare(bool buy,uint128 size) internal {
        prepare(buy,size);
        if (block.chainid == 99901) {
            p.sourceChain = 999;
            p.asset = 159;
        }
    }

    function _fresh() internal {
        _prepare(false,0);
        o.minOut = 0;
        seal();
        vm.prank(trader);
        v.reconcileAtomic(o,p,sig[0],sig[1]);
    }

    function _swap(bool buy) internal {
        _prepare(buy,Q);
        seal();
        execute();
    }

    function _allow(address user,uint256 x,uint256 y) internal {
        vm.prank(user);
        base.approve(address(lp),x);
        vm.prank(user);
        usd.approve(address(lp),y);
    }

    function _add(address user,uint128 x,uint128 y) internal returns (uint256 n) {
        uint256 a;
        uint256 b;
        (n,a,b) = lp.previewJoin(x,y);
        uint256 before0 = base.balanceOf(user);
        uint256 before1 = usd.balanceOf(user);
        uint256 beforeShares = lp.sharesOf(user);
        uint256 version = v.revision();
        _allow(user,a,b);
        vm.prank(user);
        lp.join(x,y,n,version,block.timestamp + 30);
        require(before0 - base.balanceOf(user) == a && before1 - usd.balanceOf(user) == b);
        require(lp.sharesOf(user) == beforeShares+n);
        require(base.allowance(user,address(lp)) == 0 && usd.allowance(user,address(lp)) == 0);
        require(base.balanceOf(address(lp)) == 0 && usd.balanceOf(address(lp)) == 0);
    }

    function _redeem(address user,uint256 n) internal returns (uint256 fee) {
        uint256 a;
        uint256 b;
        (a,b,fee) = lp.previewExit(user,n);
        uint256 before0 = base.balanceOf(user);
        uint256 before1 = usd.balanceOf(user);
        uint256 beforeShares = lp.sharesOf(user);
        uint256 version = v.revision();
        vm.prank(user);
        lp.exit(n,a,b,version,block.timestamp + 30);
        require(base.balanceOf(user) == before0+a && usd.balanceOf(user) == before1+b+fee);
        require(lp.sharesOf(user)+n == beforeShares);
    }

    function _rejectCall(address user,bytes memory data) internal {
        uint256 version = v.revision();
        uint256 issued = lp.supply();
        uint256 a = base.balanceOf(user);
        uint256 b = usd.balanceOf(user);
        vm.prank(user);
        (bool ok,) = address(lp).call(data);
        require(!ok && issued == lp.supply() && v.revision() == version, "expected atomic revert");
        require(base.balanceOf(user) == a && usd.balanceOf(user) == b);
    }

    function _wait() internal { vm.warp(block.timestamp + lp.HOLD() + 1); }

    function _earned(address user) internal view returns (uint256 n) { (,,,n,,,,,,) = lp.position(user); }
}

contract PublicLiquidity2311Test is LiquidityFixture2311 {
    function testNewMarketRehearsalMainnetIDs() public {
        address old = address(v);
        _launch(true);
        _add(alice,8e15,560_000);
        _swap(true);
        _swap(false);
        require(address(v) != old && lp.totalFees() > 0 && v.economicExposure() == 8e15);
        _wait();
        _redeem(alice,lp.supply());
        require(lp.supply() == 0 && lp.providers() == 0);
        solvent();
    }

    function testDifferentLPsAndNoCrossOwnerClaim() public {
        uint256 n = _add(alice,1e15,70_000);
        require(n == 1e15);
        _add(bob,3e15,210_000);
        _add(carol,7e15,490_000);
        require(lp.providers() == 3 && lp.supply() == 11e15);
        _rejectCall(alice,abi.encodeCall(L.exit,(n,0,0,v.revision(),block.timestamp)));
        _wait();
        _rejectCall(alice,abi.encodeCall(L.exit,(n + 1,0,0,v.revision(),block.timestamp)));
        _rejectCall(trader,abi.encodeCall(L.exit,(1,0,0,v.revision(),block.timestamp)));
        _rejectCall(alice,abi.encodeCall(L.exit,(n,n + 1,0,v.revision(),block.timestamp)));
        _rejectCall(alice,abi.encodeCall(L.exit,(n,0,70_001,v.revision(),block.timestamp)));
        _redeem(alice,n/4);
        require(lp.sharesOf(alice) == n*3/4);
        _redeem(alice,n*3/4);
        require(lp.providers() == 2 && lp.sharesOf(bob) == 3e15 && lp.sharesOf(carol) == 7e15);
        _redeem(carol,7e15);
        _redeem(bob,3e15);
        require(lp.providers() == 0 && lp.supply() == 0 && v.available(address(base)) == 0);
        solvent();
    }

    function testNoDonationOrFrontRunInflation() public {
        base.mint(address(v),2 ether);
        usd.mint(address(v),100e6);
        require(_add(alice,1e15,999_999) == 1e15);
        require(v.economicExposure() == 1e15 && v.available(address(usd)) == 70_000);
        require(_add(bob,7e15,70_000) == 1e15);
        require(lp.sharesOf(trader) == 0);
        _wait();
        _redeem(alice,1e15);
        _redeem(bob,1e15);
        require(base.balanceOf(address(v)) == 2 ether && usd.balanceOf(address(v)) == 100e6);
        require(lp.supply() == 0 && lp.totalFees() == 0);
    }

    function testNoPartialJoinOrUnsupportedAsset() public {
        bytes memory data = abi.encodeCall(L.join,(1e15,70_000,1e15,v.revision(),block.timestamp));
        _rejectCall(alice,data);
        _allow(alice,1e15,69_999);
        _rejectCall(alice,data);
        _allow(alice,1e15,70_000);
        LPToken2311(address(usd)).configure(1,lp);
        _rejectCall(alice,data);
        LPToken2311(address(usd)).configure(2,lp);
        _rejectCall(alice,data);
        LPToken2311(address(usd)).configure(0,lp);
        LPToken2311(address(usd)).burn(alice,usd.balanceOf(alice));
        _rejectCall(alice,data);
        require(base.balanceOf(address(v)) == 0 && usd.balanceOf(address(v)) == 0);
    }

    function testReentryRejectedWithAtomicDeposit() public {
        LPToken2311(address(usd)).configure(3,lp);
        _add(alice,1e15,70_000);
        require(LPToken2311(address(usd)).rejected());
        solvent();
    }

    function testZeroDustDeadlineAndMax() public {
        uint256 ver = v.revision();
        _allow(alice,1e18,70e6);
        _rejectCall(alice,abi.encodeCall(L.join,(0,0,1,ver,block.timestamp)));
        _rejectCall(alice,abi.encodeCall(L.join,(1e11,70_000,1,ver,block.timestamp)));
        _rejectCall(alice,abi.encodeCall(L.join,(1e15,70_000,0,ver,block.timestamp)));
        _rejectCall(alice,abi.encodeCall(L.join,(1e15,70_000,1,ver,block.timestamp-1)));
        _rejectCall(alice,abi.encodeCall(L.join,(1e15,70_000,1,ver,block.timestamp+901)));
        _rejectCall(alice,abi.encodeCall(L.join,(1e15,70_000,1e15+1,ver,block.timestamp)));
        _rejectCall(alice,abi.encodeCall(L.join,(1e18,70e6,1,ver,block.timestamp)));
        (,,,,,,uint256 room,,,) = lp.state();
        require(room == h.maxResidual() && room == 5e16);
        _rejectCall(alice,abi.encodeCall(L.join,(6e16,4200000,1,ver,block.timestamp)));
        _add(alice,5e16,3500000);
        (,,,,,,room,,,) = lp.state();
        require(room == 0 && !h.riskBreach());
    }

}

contract PublicLiquidityRisk2311Test is LiquidityFixture2311 {
    function testReservationRaceAndReplay() public {
        _add(alice,4e15,280_000);
        _prepare(true,Q);
        seal();
        uint256 version = v.revision();
        _allow(carol,1e15,70_000);
        bytes memory stale = abi.encodeCall(L.join,(1e15,70_000,1,version,block.timestamp));
        _add(bob,2e15,140_000);
        _rejectCall(carol,stale);
        reject("version");
        _swap(false);
        require(v.economicExposure() == 6e15+Q);
        _wait();
        version = v.revision();
        _redeem(alice,1e15);
        _rejectCall(alice,abi.encodeCall(L.exit,(1e15,0,0,version,block.timestamp)));
        solvent();
    }

    function testLivePrincipalSwapFeeDistributionAndExit() public {
        _add(alice,6e15,420_000);
        uint256 av = v.available(address(base));
        _swap(true);
        require(v.available(address(base)) == av-Q);
        uint256 earned1 = _earned(alice);
        require(earned1 > 0 && earned1 <= lp.totalFees());
        _add(bob,3e15,350_000);
        require(_earned(bob) == 0 && _earned(alice) == earned1);
        _swap(false);
        require(_earned(bob) > 0 && _earned(alice) > earned1);
        uint256 fees = lp.totalFees();
        require(_earned(alice) + _earned(bob) <= fees);
        _wait();
        require(_redeem(bob,lp.sharesOf(bob)/2) > 0);
        require(_redeem(bob,lp.sharesOf(bob)) == 0);
        require(_redeem(alice,lp.sharesOf(alice)) > 0);
        require(lp.supply() == 0 && lp.providers() == 0 && v.economicExposure() == 0);
        require(v.available(address(usd)) == 0 && lp.totalFees() == fees);
        require(usd.balanceOf(address(v)) == fees - lp.paidFees() && fees - lp.paidFees() <= 3);
        _fresh();
        _add(carol,1e15,70_000);
        require(_earned(carol) == 0);
        _add(alice,1e15,70_000);
        require(_earned(alice) == 0 && lp.totalFees() == fees);
        solvent();
    }

    function testNoZeroValueRemainderAfterPartialExit() public {
        _add(alice,1e15,70_000);
        _add(bob,1e15,70_000);
        _swap(true);
        _wait();
        _rejectCall(alice,abi.encodeCall(L.exit,(1e15-1,0,0,v.revision(),block.timestamp)));
        _redeem(alice,1e15);
        _redeem(bob,1e15);
        require(lp.supply() == 0);
    }

    function testOneSidedPoolStillRedeemable() public {
        _add(alice,Q,35_000);
        _swap(true);
        require(v.available(address(base)) == 0);
        _allow(bob,Q,35_000);
        _rejectCall(bob,abi.encodeCall(L.join,(Q,35_000,1,v.revision(),block.timestamp)));
        _wait();
        _redeem(alice,Q);
        require(v.economicExposure() == 0 && v.available(address(usd)) == 0 && lp.supply() == 0);
        solvent();
    }

    function testStaleAndPausedRedemptionDoesNotUnpause() public {
        _add(alice,4e15,280_000);
        _swap(true);
        _wait();
        require(!h.marginFresh());
        _allow(carol,1e15,70_000);
        _rejectCall(carol,abi.encodeCall(L.join,(1e15,70_000,1,v.revision(),block.timestamp)));
        vm.prank(guardian);
        v.pause();
        require(v.paused());
        (,,,,,,,,bool canJoin,bool canExit) = lp.state();
        require(!canJoin && canExit);
        _redeem(alice,lp.supply());
        require(v.paused() && lp.supply() == 0 && v.available(address(usd)) == 0);
        _rejectCall(alice,abi.encodeCall(L.resume,()));
        vm.prank(guardian);
        lp.resume();
        require(!v.paused() && h.operator() == address(0));
        solvent();
    }

    function testOnlySelfJoinResetsLock() public {
        _add(alice,Q,35_000);
        _add(bob,Q,35_000);
        _wait();
        _fresh();
        _add(alice,Q,35_000);
        _rejectCall(alice,abi.encodeCall(L.exit,(Q,0,0,v.revision(),block.timestamp)));
        _redeem(bob,Q);
        _wait();
        _redeem(alice,Q*2);
        require(lp.supply() == 0);
    }

    function testSetupProtectedAndActivationNotRepeatable() public {
        _rejectCall(address(this),abi.encodeCall(L.activate,(v,h)));
        vm.prank(guardian);
        v.pause();
        vm.expectRevert();
        v.proposeTreasury(alice);
        vm.expectRevert();
        h.configure(alice,uint64(block.timestamp + 60),1);
        vm.expectRevert();
        v.setLimits(0,4e16,5e16,1e15,1e16);
        vm.prank(guardian);
        lp.resume();
        vm.expectRevert();
        v.earmark(address(usd),0,0);
        vm.expectRevert();
        v.withdraw(address(base),1,false);
        require(v.treasury() == address(lp) && v.proposedTreasury() == address(0));
    }

    function testRejectedHedgeDataNeverCreditsCapital() public {
        _add(alice,4e15,280_000);
        _prepare(false,Q);
        p.read.freeMargin = 0;
        seal();
        reject("residual exposure");
        _prepare(true,Q);
        seal();
        sig[3] = sig[2];
        reject("price signature");
        require(lp.totalFees() == 0 && lp.supply() == 4e15);
        vm.prank(vm.addr(1));
        h.invalidatePosition();
        require(!h.marginFresh());
        _allow(carol,1e15,70_000);
        _rejectCall(carol,abi.encodeCall(L.join,(1e15,70_000,1,v.revision(),block.timestamp)));
        _wait();
        _redeem(alice,4e15);
        solvent();
    }

    function testDeficitProtectsBothSidesAndAtomicExit() public {
        _add(alice,4e15,280_000);
        _wait();
        LPToken2311(address(usd)).burn(address(v),1);
        _rejectCall(alice,abi.encodeCall(L.exit,(4e15,0,0,v.revision(),block.timestamp)));
        usd.mint(address(v),1);
        usd.blockOutput();
        _rejectCall(alice,abi.encodeCall(L.exit,(4e15,0,0,v.revision(),block.timestamp)));
        require(base.balanceOf(address(v)) == 4e15 && lp.sharesOf(alice) == 4e15);
        solvent();
    }

    function testFuzzClippingAndNoDilution(uint64 x,uint32 y) public {
        uint128 a = uint128(uint256(x) % 1e16 + 1e12);
        uint128 b = uint128(uint256(y) % 700_000 + 70);
        _add(alice,3e15,210_000);
        uint256 n = _add(bob,a,b);
        (uint256 old0,uint256 old1,) = lp.previewExit(alice,3e15);
        require(old0 >= 3e15 && old1 >= 210_000);
        _wait();
        _redeem(bob,n);
        require(base.balanceOf(bob) <= 10 ether && usd.balanceOf(bob) <= 1000e6);
        _redeem(alice,3e15);
        require(v.economicExposure() == 0 && lp.supply() == 0);
        solvent();
    }

    function testFuzzRedemptionAndFeeConservation(uint128 seed) public {
        _add(alice,6e15,420_000);
        _add(bob,4e15,280_000);
        _swap(true);
        uint256 n = uint256(seed) % (6e15 - 2e12) + 1e12;
        _wait();
        _redeem(alice,n);
        require(lp.sharesOf(alice) == 6e15-n && lp.sharesOf(bob) == 4e15);
        _redeem(bob,4e15);
        _redeem(alice,6e15-n);
        require(v.available(address(usd)) == 0 && lp.paidFees() <= lp.totalFees());
        solvent();
    }
}
