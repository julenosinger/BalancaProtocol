// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {LiquidityFixture2311} from "./PublicLiquidity2311.t.sol";

contract LPSequence2311 {
    PublicLiquidityInvariant2311 private immutable subject;
    constructor() { subject = PublicLiquidityInvariant2311(msg.sender); }
    function action(uint8 owner, uint8 kind, uint64 amount) external {
        subject.step(owner,kind,amount);
    }
}

// Stateful sequence of three independent participants and a separate swapper.
// The only external dependency replaced is the deterministic V5 test environment.
contract PublicLiquidityInvariant2311 is LiquidityFixture2311 {
    address[] private targets;
    uint256 private generated;
    address[3] private participants;
    function targetContracts() external view returns (address[] memory) { return targets; }
    function setUp() public override {
        super.setUp();
        participants = [alice,bob,carol];
        targets.push(address(new LPSequence2311()));
        _add(alice,4e15,280_000);
        _add(bob,3e15,210_000);
        _add(carol,2e15,140_000);
    }

    function step(uint8 owner,uint8 kind,uint64 amount) external {
        require(msg.sender == targets[0]);
        address user = participants[owner % 3];
        uint256 mode = kind % 5;
        if (mode <= 1) {
            if (!h.marginFresh()) _fresh();
            uint128 x = uint128(uint256(amount) % 1e15 + 1e13);
            uint128 y = 100_000;
            try lp.previewJoin(x,y) returns (uint256,uint256,uint256) {
                _add(user,x,y);
            } catch { /* infeasible deposit, no transfer */ }
        } else if (mode == 2) {
            uint256 n = lp.sharesOf(user);
            if (n == 0) return;
            uint256 units = n * (uint256(amount % 4)+1) / 4;
            if (units == 0) return;
            (uint256 x,uint256 y,) = lp.previewExit(user,units);
            if (x + y == 0) return;
            _wait();
            _redeem(user,units);
        } else {
            if (v.dailyVolume()+Q > v.dailyVolumeLimit()) return;
            bool buy = mode == 3;
            if (lp.supply() == 0 || (buy && v.available(address(base)) <= Q)
                || (!buy && (v.available(address(usd)) <= 50_000 || v.economicExposure() >= 4e16))) return;
            (,,,uint128 previous) = v.ledger(address(usd));
            _swap(buy);
            (,,,uint128 current) = v.ledger(address(usd));
            require(current > previous);
            generated += current - previous;
        }
    }

    struct Reconciliation {
        uint256 units;
        uint256 count;
        uint256 pendingRevenue;
        uint256 baseEntitlement;
        uint256 usdEntitlement;
        uint256 allBase;
        uint256 allQuote;
    }

    function _accumulate(Reconciliation memory r,address user) private view {
        uint256 n = lp.sharesOf(user);
        r.allBase += base.balanceOf(user);
        r.allQuote += usd.balanceOf(user);
        if (n == 0) return;
        r.count++;
        r.units += n;
        (uint256 x,uint256 y,uint256 fee) = lp.previewExit(user,n);
        r.baseEntitlement += x;
        r.usdEntitlement += y;
        r.pendingRevenue += fee;
    }

    function invariantLiquidityOwnershipAndConservation() public view {
        solvent();
        Reconciliation memory r;
        r.allBase = base.balanceOf(trader) + base.balanceOf(address(v));
        r.allQuote = usd.balanceOf(trader) + usd.balanceOf(address(v));
        for (uint256 i; i < 3; i++) _accumulate(r,participants[i]);
        require(r.allBase == 40 ether && r.allQuote == 4000e6, "all tokens reconciled");
        require(r.units == lp.supply() && r.count == lp.providers(), "supply");
        require(lp.totalFees() == generated && r.pendingRevenue + lp.paidFees() <= generated, "revenue");
        require(r.baseEntitlement <= v.available(address(base)) && r.usdEntitlement <= v.available(address(usd)), "redemption");
        require(v.treasury() == address(lp) && h.operator() == address(0), "segregation");
        require(base.balanceOf(address(lp)) == 0 && usd.balanceOf(address(lp)) == 0, "transit");
    }
}
