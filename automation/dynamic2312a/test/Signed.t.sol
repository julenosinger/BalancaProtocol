// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {Fixture,LocalAsset,Reference} from "./Fixture.sol";
import {DynamicMarket} from "../src/DynamicMarket.sol";
import {SignedMainnetPropAMM} from "../src/SignedMainnetPropAMM.sol";
import {Inventory} from "../src/Inventory.sol";

contract SignedTest is Fixture {
    address constant KEEPER=address(0xc0de);
    bytes32 constant POLICY=keccak256("local test policy");
    function setUp() public override {
        super.setUp();
        vm.chainId(99901);
        a=LocalAsset(0xbA876237B0F021A6c6D852d6c26E107997cC5E81);
        b=LocalAsset(0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65);
        roles[0]=address(a);roles[1]=address(b);
        vm.etch(address(a),address(new LocalAsset(18)).code);
        vm.etch(address(b),address(new LocalAsset(6)).code);
        vm.etch(0xC80648b76312C2F0D8867811e0a4488F6CA001F6,address(new Reference()).code);
        m=new SignedMainnetPropAMM(roles,excluded,POLICY,2000,1,15,KEEPER);
        require(m.paused()&&m.revision()==0);
        m.halt(false);
        fund(trader);fund(address(this));fund(lp);
    }
    function observation(bytes32 act) internal view returns(Inventory.Frame memory f){
        f=frame(act);f.sourceChain=999;f.asset=159;
        f.infoBlock=keccak256(abi.encode(f.first,POLICY));f.readBlock=keccak256(abi.encode(f.second,POLICY));
    }
    function capital(uint128 x) internal {
        Inventory.Frame memory f=observation(m.JOIN());
        bytes[4] memory sig=attest(f);
        m.join(x,uint128(uint256(x)*67e6/1e18),x,DEAD,f,sig);
        SignedMainnetPropAMM s=SignedMainnetPropAMM(address(m));
        if(!s.tradingEnabled())s.enableTrading(m.revision());
    }
    function swap(bool buy,uint128 size) internal {
        (DynamicMarket.Order memory o,)=order(buy,size);o.executor=KEEPER;
        Inventory.Frame memory f=observation(m.action(o));f.pricedSize=size;
        bytes[4] memory sig=attest(f);
        (Inventory.Quote memory q,bytes32 d)=m.firm(o,f,sig);
        uint256 w=a.balanceOf(trader);uint256 u=b.balanceOf(trader);
        bytes memory consent=sign(5,d);
        vm.prank(KEEPER);m.settle(o,f,sig,consent);
        require(buy? a.balanceOf(trader)-w==q.output && u-b.balanceOf(trader)==q.input+o.executorFee :
            b.balanceOf(trader)-u==q.output && w-a.balanceOf(trader)==q.input+o.executorFee);
        require(buy?q.input<=q.bookBound:q.output>=q.bookBound);
        require(m.x()==a.balanceOf(address(m))&&m.y()==b.balanceOf(address(m)));
        vm.expectRevert("order");vm.prank(KEEPER);m.settle(o,f,sig,consent);
    }
    function testSeparateReleasePublicJoinAndLastBurn() public {
        SignedMainnetPropAMM s=SignedMainnetPropAMM(address(m));
        vm.expectRevert();s.enableTrading(1);
        Inventory.Frame memory f=observation(m.JOIN());
        bytes[4] memory sig=attest(f);
        vm.prank(lp);m.join(4e16,2680000,4e16,DEAD,f,sig);
        uint256 rev=m.revision();
        require(!s.tradingEnabled()&&m.balanceOf(lp)==4e16);
        vm.expectRevert();vm.prank(lp);s.enableTrading(rev);
        vm.expectRevert();s.enableTrading(rev-1);
        (DynamicMarket.Order memory o,)=order(true,1e15);o.executor=KEEPER;
        f=observation(m.action(o));f.pricedSize=o.size;sig=attest(f);
        vm.expectRevert();m.firm(o,f,sig);
        s.enableTrading(rev);
        vm.expectRevert("changed");m.firm(o,f,sig);
        o.executor=address(2001);
        f=observation(m.action(o));f.pricedSize=o.size;sig=attest(f);
        vm.expectRevert();m.firm(o,f,sig);
        vm.expectRevert();vm.prank(lp);m.transfer(KEEPER,1);
        vm.expectRevert();vm.prank(lp);m.transfer(roles[3],1);
        capital(4e16);
        require(m.totalSupply()==8e16&&m.balanceOf(lp)==m.balanceOf(address(this)));
        swap(false,1e15);swap(true,1e15);
        require(m.y()>5360000&&m.lifetimeFees()>0);
        m.halt(true);m.halt(false);require(!s.tradingEnabled());
        s.enableTrading(m.revision());
        uint256 half=m.y()/2;
        rev=m.capitalRevision();
        vm.prank(lp);m.exit(4e16,4e16,half,rev,DEAD);
        require(s.tradingEnabled()&&m.y()>=half);
        m.exit(4e16,4e16,half,rev+1,DEAD);
        require(!s.tradingEnabled()&&m.totalSupply()==0&&!m.paused());
    }
    function testSignedBothDirectionsAtEveryScale() public {
        uint128[4] memory factors=[uint128(2),10,100,1000];
        for(uint256 i;i<factors.length;i++){
            uint128 k=factors[i];
            capital(4e16);capital(4e16*(k-1));
            (uint256 target,int256 skew)=m.state(67e6);
            require(skew==0&&target==4e16*k);
            swap(false,1e15*k);swap(true,1e15*k);
            uint256 h=m.totalSupply()/2;
            m.exit(h,1,1,m.capitalRevision(),DEAD);
            m.halt(true);
            m.exit(m.totalSupply(),1,1,m.capitalRevision(),DEAD);
            require(m.totalSupply()==0&&m.x()==0&&m.y()==0);
            m.halt(false);
        }
        require(m.nonces(trader)==8);
    }
    function testSignedMandateAndNetwork() public {
        vm.expectRevert("mandate");new SignedMainnetPropAMM(roles,excluded,0,2000,1,15,KEEPER);
        vm.expectRevert("mandate");new SignedMainnetPropAMM(roles,excluded,POLICY,2000,1,16,KEEPER);
        vm.chainId(99801);
        roles[0]=0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234;
        roles[1]=0x7D29d8047B905000459c0E80c34a26CeedcB47b2;
        vm.expectRevert("Mainnet only");new SignedMainnetPropAMM(roles,excluded,POLICY,2000,1,15,KEEPER);
    }
    function testSignedNoSubstitution() public {
        Inventory.Frame memory f=observation(m.JOIN());
        bytes[4] memory sig=attest(f);
        DynamicMarket other=new SignedMainnetPropAMM(roles,excluded,keccak256("another"),2000,1,15,KEEPER);
        require(other.paused()&&other.revision()==0);
        other.halt(false);
        vm.expectRevert("proof");other.firmJoin(4e16,2680000,f,sig);
        f.book=bytes32(uint256(91));
        vm.expectRevert("proof");m.firmJoin(4e16,2680000,f,sig);
        sig=attest(f);sig[1]=sig[0];
        vm.expectRevert("proof");m.firmJoin(4e16,2680000,f,sig);
        require(m.totalSupply()==0);
    }
    function testClosedBootAndRecovery() public {
        m=new SignedMainnetPropAMM(roles,excluded,POLICY,2000,1,15,KEEPER);
        Inventory.Frame memory f=observation(m.JOIN());
        bytes[4] memory sig=attest(f);
        vm.expectRevert("changed");m.join(4e16,2680000,1,DEAD,f,sig);
        (DynamicMarket.Order memory o,)=order(false,1e15);o.executor=KEEPER;
        Inventory.Frame memory g=observation(m.action(o));g.pricedSize=o.size;
        bytes[4] memory proof=attest(g);
        vm.expectRevert("changed");m.firm(o,g,proof);
        vm.expectRevert("guardian");vm.prank(trader);m.halt(false);
        m.halt(false);
        vm.expectRevert("changed");m.firmJoin(4e16,2680000,f,sig);
        vm.expectRevert("changed");m.firm(o,g,proof);
        require(m.revision()==1&&m.capitalRevision()==0&&m.nonces(trader)==0);
        require(m.totalSupply()==0&&m.lastSource()==0&&!m.consumed(g.book));
    }
    function testSignedRiskFailures() public {
        Inventory.Frame memory f=observation(m.JOIN());f.marginBps=1999;
        bytes[4] memory sig=attest(f);
        vm.expectRevert(abi.encodeWithSelector(SignedMainnetPropAMM.PolicyBounds.selector));m.firmJoin(4e16,2680000,f,sig);
        f.marginBps=2000;f.costBps=0;sig=attest(f);
        vm.expectRevert(abi.encodeWithSelector(SignedMainnetPropAMM.PolicyBounds.selector));m.firmJoin(4e16,2680000,f,sig);
        f.costBps=1;f.freeRead=0;sig=attest(f);
        vm.expectRevert(abi.encodeWithSelector(SignedMainnetPropAMM.UnverifiedDepth.selector));m.firmJoin(4e16,2680000,f,sig);
        f.freeRead=1;sig=attest(f);
        vm.expectRevert("coverage");m.firmJoin(4e16,2680000,f,sig);
        f.openOrders=1;sig=attest(f);
        vm.expectRevert("hedge");m.firmJoin(4e16,2680000,f,sig);
        f.openOrders=0;f.infoPosition=-1;f.readPosition=-1;sig=attest(f);
        vm.expectRevert("entry position");m.firmJoin(4e16,2680000,f,sig);
    }
    function testSignedOldObservationAndDelayedConsent() public {
        capital(4e16);
        (DynamicMarket.Order memory o,)=order(false,1e15);o.executor=KEEPER;
        Inventory.Frame memory f=observation(m.action(o));f.pricedSize=o.size;f.first=m.lastSource();
        bytes[4] memory sig=attest(f);
        vm.expectRevert("evidence");m.firm(o,f,sig);
        f.first=m.lastSource()+1;sig=attest(f);
        (,bytes32 d)=m.firm(o,f,sig);
        bytes memory consent=sign(5,d);
        vm.warp(DEAD+1);
        vm.expectRevert("order");vm.prank(KEEPER);m.settle(o,f,sig,consent);
        require(m.nonces(trader)==0&&!m.consumed(f.book));
    }

    function testSignedUnbackedShortCannotDependOnLockedLP() public {
        capital(4e16);
        Inventory.Frame memory f=observation(m.JOIN());
        f.hedgeDepth=2e16;f.infoPosition=-4e16;f.readPosition=f.infoPosition;
        bytes[4] memory sig=attest(f);
        vm.expectRevert("exit coverage");m.firmJoin(1e15,67000,f,sig);
        for(uint256 i=0;i<2;i++){
            (DynamicMarket.Order memory o,)=order(i==1,1e15);o.executor=KEEPER;
            f.action=m.action(o);f.pricedSize=o.size;
            sig=attest(f);
            vm.expectRevert("exit coverage");m.firm(o,f,sig);
            f.hedgeDepth=4e16;
            sig=attest(f);
            (Inventory.Quote memory q,)=m.firm(o,f,sig);
            require(q.output>0);
            f.hedgeDepth=2e16;
        }
        f.infoPosition=type(int128).min;f.readPosition=f.infoPosition;
        f.action=m.JOIN();f.pricedSize=0;sig=attest(f);
        vm.expectRevert("exit coverage");m.firmJoin(1e15,67000,f,sig);
        m.halt(true);
        m.exit(m.totalSupply(),1,1,m.capitalRevision(),DEAD);
        require(m.x()==0&&m.y()==0&&m.totalSupply()==0);
    }

    // A pending exit must not pay against a different capital state.
    // Refresh only the LP preview, with no new market data while halted.
    function pausedExitAfterTrade(bool buy) internal {
        capital(4e16);
        uint256 part=2e16;
        require(m.transfer(lp,part));
        uint256 old=m.capitalRevision();
        (uint256 x0,uint256 y0)=m.previewExit(part);
        swap(buy,1e15);
        m.halt(true);
        uint256 rev=m.capitalRevision();
        (uint256 x1,uint256 y1)=m.previewExit(part);
        require(rev==old+1);
        require(buy ? x1<x0 && y1>y0 : x1>x0 && y1<y0);
        bytes32 beforeState=keccak256(abi.encode(m.accountState(lp)));
        vm.expectRevert("changed"); vm.prank(lp); m.exit(part,1,1,old,DEAD);
        vm.expectRevert("minimum"); vm.prank(lp); m.exit(part,x0,y0,rev,DEAD);
        require(keccak256(abi.encode(m.accountState(lp)))==beforeState);
        uint256 w=a.balanceOf(lp); uint256 u=b.balanceOf(lp);
        vm.prank(lp); m.exit(part,x1,y1,rev,DEAD);
        require(a.balanceOf(lp)==w+x1 && b.balanceOf(lp)==u+y1);
        require(m.balanceOf(lp)==0 && m.totalSupply()==part && m.capitalRevision()==rev+1);
        require(m.x()==a.balanceOf(address(m)) && m.y()==b.balanceOf(address(m)));
        m.exit(part,m.x(),m.y(),rev+1,DEAD);
        require(m.totalSupply()==0 && m.x()==0 && m.y()==0);
        require(a.balanceOf(address(m))==0 && b.balanceOf(address(m))==0);
    }
    function testSignedSalePreservesExitAfterHalt() public { pausedExitAfterTrade(false); }
    function testSignedBuyPreservesExitAfterHalt() public { pausedExitAfterTrade(true); }
}
