// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {Fixture,LocalAsset,Reference} from "./Fixture.sol";
import {MainnetPropAMM,ElysiumGate} from "../src/MainnetPropAMM.sol";
import {DynamicMarket} from "../src/DynamicMarket.sol";
import {Inventory} from "../src/Inventory.sol";

// Fixtures only. The public chain capability check has no injected code or accounts.
contract PinFixture {
    function status() external view returns(uint8,uint8,uint64,uint64,uint64,uint64,uint64,uint64) {
        return (0,0,1,81,uint64(block.timestamp)*1000,0,0,7);
    }
    function requireLive(uint64) external view returns(uint64,uint64) {return(81,uint64(block.timestamp)*1000);}
    function readCost(address,uint64,uint64) external pure returns(uint64,uint64){return(90000,1);}
}

contract NativeFixture {
    fallback(bytes calldata data) external returns(bytes memory) {
        if(address(this)==address(0x813)){
            (address account,uint32 asset)=abi.decode(data,(address,uint32));
            require(account==address(88)&&asset==159);
            return abi.encode(int64(0),uint64(0),int64(0),uint32(1),false);
        }
        require(abi.decode(data,(uint32))==159);
        if(address(this)==address(0x80a))return abi.encode(ElysiumGate.PerpAsset("HYPE",1,2,10,false));
        if(address(this)==address(0x807))return abi.encode(uint64(670000));
        if(address(this)==address(0x80e))return abi.encode(uint64(670000),uint64(670000));
        revert();
    }
}

contract NativeTest is Fixture {
    function setUp() public override {
        super.setUp();
        vm.chainId(99901);
        a=LocalAsset(0xbA876237B0F021A6c6D852d6c26E107997cC5E81);
        b=LocalAsset(0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65);
        roles[0]=address(a);roles[1]=address(b);
        vm.etch(address(a),address(new LocalAsset(18)).code);
        vm.etch(address(b),address(new LocalAsset(6)).code);
        vm.etch(0xC80648b76312C2F0D8867811e0a4488F6CA001F6,address(new Reference()).code);
        vm.etch(address(0xe15),address(new PinFixture()).code);
        bytes memory data=address(new NativeFixture()).code;
        vm.etch(address(0x813),data);vm.etch(address(0x807),data);
        vm.etch(address(0x80a),data);vm.etch(address(0x80e),data);
        m=new MainnetPropAMM(roles,excluded,7,2000);
        fund(trader);fund(address(this));
    }
    function current(bytes32 act) internal view returns(Inventory.Frame memory f){
        f=frame(act);f.sourceChain=999;f.asset=159;
    }
    function deposit() internal {
        Inventory.Frame memory f=current(m.JOIN());
        m.join(1e17,67e5,1e17,DEAD,f,attest(f));
    }
    function testNativeFixtureBothSidesAndExitDuringOutage() public {
        deposit();
        for(uint256 i;i<2;i++){
            (DynamicMarket.Order memory o,)=order(i==1,1e15);
            Inventory.Frame memory f=current(m.action(o));f.pricedSize=o.size;
            bytes[4] memory sig=attest(f);
            (Inventory.Quote memory q,bytes32 d)=m.firm(o,f,sig);
            require(o.buy?q.input<=67335:q.output>=66665);
            m.settle(o,f,sig,sign(5,d));
        }
        require(m.nonces(trader)==2);
        vm.etch(address(0xe15),"");
        m.exit(m.totalSupply(),1e17,67e5,m.capitalRevision(),DEAD);
        require(m.x()==0&&m.y()==0);
    }
    function testNoSignedFallbackOnEmptyRead() public {
        Inventory.Frame memory f=current(m.JOIN());
        bytes[4] memory sig=attest(f);
        vm.etch(address(0x807),"");
        vm.expectRevert("native unavailable");m.firmJoin(1e17,67e5,f,sig);
        vm.etch(address(0xe15),"");
        vm.expectRevert();new MainnetPropAMM(roles,excluded,7,2000);
    }
    function testMarginOraclePositionAndEpoch() public {
        Inventory.Frame memory f=current(m.JOIN());f.marginBps=1999;
        bytes[4] memory sig=attest(f);
        vm.expectRevert("mandate");m.firmJoin(1e17,67e5,f,sig);
        f=current(m.JOIN());f.oracle=67000001;sig=attest(f);
        vm.expectRevert("native mark");m.firmJoin(1e17,67e5,f,sig);
        f=current(m.JOIN());f.infoPosition=-1;f.readPosition=-1;sig=attest(f);
        vm.expectRevert("native position");m.firmJoin(1e17,67e5,f,sig);
        vm.expectRevert("native pin");new MainnetPropAMM(roles,excluded,8,2000);
    }
    function testRolloverAndSizeBinding() public {
        deposit();
        (DynamicMarket.Order memory o,)=order(false,1e15);
        Inventory.Frame memory f=current(m.action(o));f.pricedSize=1e16;
        bytes[4] memory sig=attest(f);
        vm.expectRevert("size basis");m.firm(o,f,sig);
        vm.warp(100019);f.action=m.JOIN();f.observed=100019;f.validUntil=100023;sig=attest(f);
        vm.expectRevert("stale");m.firmJoin(1e17,67e5,f,sig);
    }
    function testCoverIndependentOfUserVWAP() public view {
        Inventory.Frame memory f=current(m.JOIN());
        f.freeInfo=1e6;
        uint256 before=Inventory.coverage(f);
        require(before==uint256(1e6)*1e18*10000/(uint256(67335000)*2003));
        f.ask=67335000;
        require(Inventory.coverage(f)==before);
        require(before/2<=type(uint128).max);
        f.bidDepth=uint128(before/2);
        require(Inventory.coverage(f)==before/2);
        f.askDepth=1;
        require(Inventory.coverage(f)==1);
    }
    function testMissingMetadataStopsDeposit() public {
        Inventory.Frame memory f=current(m.JOIN());
        bytes[4] memory sig=attest(f);
        vm.etch(address(0x80a),"");
        vm.expectRevert("native unavailable");m.firmJoin(1e17,67e5,f,sig);
    }
    function testRejectTestnet() public {
        vm.chainId(99801);
        roles[0]=0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234;
        roles[1]=0x7D29d8047B905000459c0E80c34a26CeedcB47b2;
        vm.expectRevert("Mainnet only");new MainnetPropAMM(roles,excluded,7,2000);
    }
}
