// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Fixture} from "./Fixture.sol";
import {DynamicMarket} from "../src/DynamicMarket.sol";
import {Inventory} from "../src/Inventory.sol";

contract ContractWallet {
    bytes32 internal authorized;
    function set(bytes32 intent) external {authorized=intent;}
    function isValidSignature(bytes32 d,bytes memory) external view returns(bytes4) {
        return d==authorized?bytes4(0x1626ba7e):bytes4(0xffffffff);
    }
}

contract DynamicTest is Fixture {
    function testSmartWalletExactDigestOnly() public {
        ContractWallet account=new ContractWallet();
        fund(address(account));
        (DynamicMarket.Order memory o,Inventory.Frame memory f)=order(true,1e15);
        o.owner=address(account);f.action=m.action(o);
        bytes[4] memory sig=attest(f);
        (,bytes32 d)=m.firm(o,f,sig);
        vm.expectRevert("wallet");m.settle(o,f,sig,"");
        account.set(d);
        m.settle(o,f,sig,"");
        require(m.nonces(address(account))==1);
    }

    function testSignedTermsStayBoundAfterReserveChange() public {
        (DynamicMarket.Order memory o,Inventory.Frame memory f)=order(true,1e15);
        bytes[4] memory sig=attest(f);
        (,bytes32 d)=m.firm(o,f,sig);
        bytes memory user=sign(5,d);
        add(lp,4e16,2680000);
        vm.expectRevert("changed");m.settle(o,f,sig,user);
        require(m.nonces(trader)==0);
    }

    function testPartialRedeemSurvivesGuardianToggle() public {
        uint256 rev=m.capitalRevision();
        m.halt(true);m.halt(false);m.halt(true);
        m.exit(1e16,1e16,670000,rev,DEAD);
        require(m.x()==3e16&&m.y()==2010000);
    }

    function testHistoricalSizeIsNotANewCeiling() public {
        add(lp,36e16,24120000);
        trade(false,5e16);trade(true,5e16);
        require(m.x()==4e17);
    }

    function testBothDirectionsAndFees() public {
        uint256 y=m.y();
        trade(false,1e15);
        trade(true,1e15);
        require(m.y()>=y+m.lifetimeFees()&&m.x()==4e16);
    }
    function testScalingAndReduction() public {
        uint128[4] memory factors=[uint128(2),10,100,1000];
        uint256 first=m.indicative(frame(0),false,1e15).capacity;
        for(uint256 i;i<4;++i) {
            uint128 k=factors[i];
            uint256 s=add(lp,4e16*(k-1),2680000*(k-1));
            (uint256 target,int256 skew)=m.state(67e6);
            require(skew==0&&target==4e16*k);
            require(m.indicative(frame(0),false,1e15).capacity==k*first);
            require(m.indicative(frame(0),true,1e15*k).input!=0);
            require(m.indicative(frame(0),false,1e15*k).output!=0);
            uint256 rev=m.capitalRevision();
            vm.prank(lp);m.exit(s,4e16*(k-1),2680000*(k-1),rev,DEAD);
        }
        add(lp,4e16,2680000);
        trade(false,1e16);
        trade(true,1e16);
    }
    function testUnbalancedInventoryAndMark() public {
        trade(false,1e15);
        (,int256 skew)=m.state(67e6);
        require(skew>0);
        (,int256 down)=m.state(33e6);
        require(down<0);
        uint128 x=uint128(m.x());uint128 y=uint128(m.y());
        add(lp,x,2*y);
        require(m.x()==x*2&&m.y()==y*2);
        (,int256 afterJoin)=m.state(67e6);
        require(skew==afterJoin);
        trade(true,4e15);
        (,int256 inverse)=m.state(67e6);
        require(inverse<0);
    }
    function testTransfersPauseAndFullExit() public {
        uint256 s=add(lp,4e16,2680000);
        vm.prank(lp);m.transfer(address(this),s/2);
        m.halt(true);
        vm.warp(200000);
        uint256 rev=m.capitalRevision();
        vm.prank(lp);m.exit(s/2,2e16,1340000,rev,200001);
        m.exit(m.balanceOf(address(this)),6e16,4020000,m.capitalRevision(),200001);
        require(m.totalSupply()==0&&m.x()==0&&m.y()==0);
        vm.expectRevert();m.exit(1,0,0,rev+2,200001);
    }
    function testDonationAndRebootstrap() public {
        m.exit(m.totalSupply(),4e16,2680000,m.capitalRevision(),DEAD);
        a.transfer(address(m),1e18);b.transfer(address(m),100e6);
        uint256 s=add(lp,4e16,100e6);
        require(m.x()==4e16&&m.y()==2680000&&s==4e16);
        (uint256 x,uint256 y)=m.previewExit(s);
        require(x==4e16&&y==2680000);
    }
    function testAtomicFailedAllowanceAndReentry() public {
        vm.prank(lp);b.approve(address(m),0);
        Inventory.Frame memory f=frame(m.JOIN());
        bytes[4] memory sig=attest(f);
        uint256 before=a.balanceOf(lp);
        vm.expectRevert();vm.prank(lp);m.join(4e16,2680000,1,DEAD,f,sig);
        require(a.balanceOf(lp)==before&&m.balanceOf(lp)==0);
        a.hook(address(m));trade(true,1e15);
        require(!a.reentered());
    }
    function testNoReplayOrWrongConsent() public {
        (DynamicMarket.Order memory o,Inventory.Frame memory f)=order(false,1e15);
        bytes[4] memory sig=attest(f);
        (,bytes32 intent)=m.firm(o,f,sig);
        bytes memory wrong=sign(4,intent);
        vm.expectRevert();m.settle(o,f,sig,wrong);
        bytes memory consent=sign(5,intent);
        m.settle(o,f,sig,consent);
        vm.expectRevert();m.settle(o,f,sig,consent);
        require(m.nonces(trader)==1);
    }
    function testInsufficientMarginVolatilityDepth() public {
        Inventory.Frame memory f=frame(0);
        f.freeRead=0;
        require(m.indicative(f,true,1e15).input==0);
        f=frame(0);f.volatilityBps=45;
        require(m.indicative(f,false,1e15).output==0);
        f=frame(0);f.bidDepth=9e14;
        require(m.indicative(f,false,1e15).capacity<1e15);
        f=frame(0);f.openOrders=1;
        require(m.indicative(f,true,1e15).capacity==0);
        f=frame(0);f.infoPosition=0;f.readPosition=0;f.hedgeDepth=1e16;
        require(m.indicative(f,false,1e15).capacity==0);
    }
    function testProofOrderAnchorPriceAndExpiry() public {
        (DynamicMarket.Order memory o,Inventory.Frame memory f)=order(true,1e15);
        bytes[4] memory sig=attest(f);
        sig[2]=sig[0];
        vm.expectRevert();m.firm(o,f,sig);
        f.anchor=0;sig=attest(f);
        vm.expectRevert();m.firm(o,f,sig);
        f=frame(m.action(o));f.ask=80e6;sig=attest(f);
        vm.expectRevert();m.firm(o,f,sig);
        f=frame(m.action(o));f.readPosition=-1;sig=attest(f);
        vm.expectRevert();m.firm(o,f,sig);
        f=frame(m.action(o));sig=attest(f);
        vm.warp(DEAD+1);
        vm.expectRevert();m.firm(o,f,sig);
    }
    function testLimitsAndCancellation() public {
        (DynamicMarket.Order memory o,Inventory.Frame memory f)=order(true,1e15);
        o.maxIn=1;f.action=m.action(o);bytes[4] memory sig=attest(f);
        vm.expectRevert();m.firm(o,f,sig);
        o.maxIn=1e10;o.minOut=2e15;f.action=m.action(o);sig=attest(f);
        vm.expectRevert();m.firm(o,f,sig);
        o.minOut=1;o.maxPoolFee=0;f.action=m.action(o);sig=attest(f);
        vm.expectRevert();m.firm(o,f,sig);
        vm.prank(trader);m.cancel(0);
        vm.expectRevert();m.firm(o,f,sig);
    }
    function testConsumedBookAndUncoveredJoin() public {
        bytes32 used=frame(0).book;
        trade(false,1e15);
        (DynamicMarket.Order memory o,Inventory.Frame memory f)=order(true,1e15);
        f.book=used;
        bytes[4] memory sig=attest(f);
        vm.expectRevert("book spent");m.firm(o,f,sig);
        f=frame(m.JOIN());f.freeInfo=1;sig=attest(f);
        vm.expectRevert("coverage");m.join(4e16,2680000,1,DEAD,f,sig);
    }
    function testDomainAndHedgeSegregation() public {
        DynamicMarket other=new DynamicMarket(roles,excluded);
        Inventory.Frame memory f=frame(m.JOIN());f.revision=0;
        bytes[4] memory sig=attest(f);
        vm.expectRevert();other.join(4e16,2680000,1,DEAD,f,sig);
        excluded.push(roles[3]);vm.expectRevert();new DynamicMarket(roles,excluded);
    }
    function testFuzzRoundTrip(uint64 raw,bool buy) public {
        uint128 size=1e14+uint128(raw%5e15);
        trade(buy,size);trade(!buy,size);
        require(m.x()==4e16&&m.y()>2680000);
    }
    function testFuzzJoinExit(uint96 raw,uint64 fraction) public {
        uint128 dx=1e14+uint128(raw%40e18);
        uint256 s=add(lp,dx,5000e6);
        uint256 p=1+fraction%s;
        uint256 rev=m.capitalRevision();
        vm.prank(lp);m.exit(p,0,0,rev,DEAD);
        if(s>p) {vm.prank(lp);m.exit(s-p,0,0,rev+1,DEAD);}
        require(m.x()>=4e16&&m.y()>=2680000);
    }
}
