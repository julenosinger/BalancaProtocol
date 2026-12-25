// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {Asset,User} from "./Participation.t.sol";
import {RevenueParticipation} from "../src/RevenueParticipation.sol";
interface Clock237 {function warp(uint256 t) external;}
contract Segregation237Test is User {
    Asset a=new Asset();
    Asset b=new Asset();
    RevenueParticipation v=new RevenueParticipation(a,b,address(this));
    User other=new User();
    Clock237 constant clock=Clock237(address(uint160(uint256(keccak256("hevm cheat code")))));
    // floor(floor(10e6 * 1e27 / 8366600265340) * 8366600265340 / 1e27)
    // leaves exactly 1 micro-USDC in this segregated vault.
    uint256 constant retained = 1;
    function setUp() public {
        a.mint(address(this),2 ether);
        b.mint(address(this),150e6);
        join(v,1 ether,70e6,1);
        b.approve(address(v),10e6);
        v.distribute(10e6,86400);
        clock.warp(v.end());
    }
    function testRevenueImpairedFreezeAndRecovery() public {
        b.burn(address(v),1);
        uint256 units=v.supply();
        try v.collect(){revert();}catch{}
        try this.exit(v,units){revert();}catch{}
        require(v.paid()==0 && v.supply()==units);
        b.mint(address(v),1);
        v.collect();
        exit(v,units);
        require(b.balanceOf(address(this))==150e6-retained && v.supply()==0);
    }
    function testNoRecycledClaimOnNewCycle() public {
        exit(v,v.supply());
        a.mint(address(other),1 ether);
        b.mint(address(other),70e6);
        other.join(v,1 ether,70e6,1);
        v.collect();
        try v.collect(){revert();}catch{}
        other.exit(v,v.supply());
        require(b.balanceOf(address(other))==70e6 && b.balanceOf(address(this))==150e6-retained);
        require(b.balanceOf(address(v))==retained && v.paid()+retained==v.funded());
    }
    function testFuzzSegregateUnsolicitedTokens(uint64 donation) public {
        b.mint(address(v),donation);
        exit(v,v.supply());
        v.collect();
        require(b.balanceOf(address(v))==uint256(donation)+retained);
        require(b.balanceOf(address(this))==150e6-retained && a.balanceOf(address(this))==2 ether);
    }
}