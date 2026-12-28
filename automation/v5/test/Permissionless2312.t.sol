// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Fixture2311A} from "./PublicLiquidity2311A.t.sol";

contract Permissionless2312Test is Fixture2311A {
    function testIndependentMarginBoundaryAndNoProviderMargin() external {
        _createMarket(true);
        _opening(65e6);
        p.info.freeMargin = 10e6 - 1;
        p.read.freeMargin = 10e6;
        seal();
        _invalid();
        _opening(65e6);
        p.info.freeMargin = 10e6;
        p.read.freeMargin = 10e6;
        seal();
        marketLP.prime(o,p,m,sig);
        uint256 oldB = base.balanceOf(alice);
        uint256 oldQ = usd.balanceOf(alice);
        uint256 n = _add(alice,2e15,130_000);
        require(base.balanceOf(alice) + 2e15 == oldB);
        require(usd.balanceOf(alice) + 130_000 == oldQ);
        _redeem(alice,n);
        require(base.balanceOf(alice) == oldB && usd.balanceOf(alice) == oldQ);
        require(lp.supply() == 0 && lp.bootstrapPrice() == 0);
        solvent();
    }

    function testFuzzTwoOwnersExitDuringPauseAndProofOutage(uint64 seed) external {
        _prime(65e6);
        uint256 first = _add(alice,4e15,260_000);
        uint256 second = _add(bob,2e15,130_000);
        vm.prank(guardian);
        v.pause();
        vm.warp(block.timestamp + 1 days);
        uint256 amount = 1 + uint256(seed) % (first-1);
        _redeem(alice,amount);
        (uint256 b,uint256 q,uint256 revenue) = lp.previewExit(bob,second);
        require(b >= 2e15 && q >= 130_000 && revenue == 0);
        _redeem(bob,second);
        _redeem(alice,first-amount);
        require(v.paused() && lp.providers()==0 && lp.supply()==0);
        solvent();
    }
}
