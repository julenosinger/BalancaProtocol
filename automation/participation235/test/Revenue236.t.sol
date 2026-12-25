// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {Asset,User} from "./Participation.t.sol";
import {RevenueParticipation} from "../src/RevenueParticipation.sol";
interface Clock236 { function warp(uint256 at) external; }
contract Peer236 is User {
    function collect(RevenueParticipation v) public {v.collect();}
    function publish(RevenueParticipation v) public {v.distribute(1,86400);}
}
contract Revenue236Test is User {
    Clock236 constant clock=Clock236(address(uint160(uint256(keccak256("hevm cheat code")))));
    Asset a=new Asset();
    Asset b=new Asset();
    RevenueParticipation v=new RevenueParticipation(a,b,address(this));
    Peer236 peer=new Peer236();
    function setUp() public {
        a.mint(address(this),1 ether);b.mint(address(this),80e6);
        a.mint(address(peer),1 ether);b.mint(address(peer),70e6);
        join(v,1 ether,70e6,1);
        b.approve(address(v),10e6);
        v.distribute(10e6,86400);
    }
    function testNoPriorRevenueAndNoClaimOnPrincipal() public {
        clock.warp(v.start()+43200);
        peer.join(v,1 ether,70e6,1);
        try peer.collect(v){revert();}catch{}
        clock.warp(v.end());
        peer.collect(v);v.collect();
        require(b.balanceOf(address(peer))<=2500000 && b.balanceOf(address(this))>=7499999);
        require(b.balanceOf(address(v))>=140e6);
        try peer.collect(v){revert();}catch{}
    }
    function testExitKeepsAccruedRightsOnly() public {
        clock.warp(v.start()+43200);
        exit(v,v.supply());
        peer.join(v,1 ether,70e6,1);
        clock.warp(v.end());v.collect();peer.collect(v);
        require(v.paid()<=10e6 && b.balanceOf(address(peer))<=5e6);
        require(b.balanceOf(address(this))>=74999999);
    }
    function testNoDonationRevenueOrUntrustedPublish() public {
        b.mint(address(v),1e6);
        try peer.publish(v){revert();}catch{}
        try v.collect(){revert();}catch{}
        require(v.funded()==10e6 && v.quoteAssets()==70e6);
    }
    function testFuzzConservation(uint32 time) public {
        clock.warp(v.start()+uint256(time)%86400);
        peer.join(v,1 ether,70e6,1);
        clock.warp(v.end());
        exit(v,v.units(address(this)));peer.exit(v,v.units(address(peer)));
        try v.collect(){}catch{}
        try peer.collect(v){}catch{}
        require(v.paid()<=10e6 && v.supply()==0 && b.balanceOf(address(v))==10e6-v.paid());
        require(b.balanceOf(address(peer))>=70e6 && b.balanceOf(address(this))>=70e6);
    }
}
