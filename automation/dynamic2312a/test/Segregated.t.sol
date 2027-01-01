// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {Fixture, LocalAsset, LocalArb, Reference} from "./Fixture.sol";
import {SignedMainnetPropAMM} from "../src/SignedMainnetPropAMM.sol";
import {DynamicMarket} from "../src/DynamicMarket.sol";
import {Inventory} from "../src/Inventory.sol";

// Local, signed candidate only. No legacy or native deployment is modified.
// Use the dual of Inventory.coverage: solve for the smallest integer margin
// that pays the adverse mark for each endpoint, without calling coverage().
contract SegregatedTest is Fixture {
    address constant oldPool = 0xC80648b76312C2F0D8867811e0a4488F6CA001F6;
    address constant keeper = address(0xc0de);
    bytes32 constant policy = keccak256("isolated test mandate");
    DynamicMarket sibling;

    function setUp() public override {
        vm.chainId(99901);
        vm.warp(100000);
        a=LocalAsset(0xbA876237B0F021A6c6D852d6c26E107997cC5E81);
        b=LocalAsset(0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65);
        vm.etch(address(a),address(new LocalAsset(18)).code);
        vm.etch(address(b),address(new LocalAsset(6)).code);
        vm.etch(oldPool,address(new Reference()).code);
        vm.etch(address(100),address(new LocalArb()).code);
        roles=[address(a),address(b),address(this),address(89),vm.addr(1),vm.addr(2),vm.addr(3),vm.addr(4)];
        trader=vm.addr(5);
        excluded.push(address(80));
        sibling=new SignedMainnetPropAMM(roles,excluded,policy,2000,1,15,keeper);
        m=sibling;
        require(m.paused());
        m.halt(false);
        fund(address(this));
        seed(4e16);
        excluded.push(roles[3]);
        roles[3]=address(88);
        m=new SignedMainnetPropAMM(roles,excluded,policy,2000,1,15,keeper);
        require(m.paused());
        m.halt(false);
        fund(address(this));
        fund(trader);
        require(m.market()!=sibling.market() && sibling.hedge()!=m.hedge());
        // Unrelated funds must not make an undercollateralized action admissible.
        a.mint(oldPool,9e18); b.mint(oldPool,8e9);
        a.mint(address(80),7e18); b.mint(address(80),6e9);
        a.mint(address(m),123); b.mint(address(m),456);
    }

    function sample(bytes32 key) internal view returns(Inventory.Frame memory f) {
        f=frame(key);
        f.sourceChain=999;
        f.asset=159;
        f.infoBlock=keccak256(abi.encode(m.market(),f.first));
        f.readBlock=keccak256(abi.encode(m.market(),f.second));
    }

    function seed(uint128 size) internal {
        Inventory.Frame memory f=sample(m.JOIN());
        m.join(size,uint128(uint256(size)*67e6/1e18),size,DEAD,f,attest(f));
        SignedMainnetPropAMM(address(m)).enableTrading(m.revision());
    }

    function magnitude(int256 n) internal pure returns(uint256) {
        return uint256(n<0 ? -n : n);
    }

    function need(int256 p,uint256 x,uint256 afterX) internal pure returns(uint128) {
        uint256 peak=magnitude(p);
        if(magnitude(p+int256(x))>peak) peak=magnitude(p+int256(x));
        if(magnitude(p+int256(afterX))>peak) peak=magnitude(p+int256(afterX));
        require(peak<=type(uint128).max);
        return uint128(peak);
    }

    function conservation() internal view {
        require(a.balanceOf(address(m))==m.x()+123 && b.balanceOf(address(m))==m.y()+456,"uncredited gifts");
        require(sibling.x()==4e16 && sibling.y()==2680000 && sibling.totalSupply()==4e16,"sibling ledger");
        require(a.balanceOf(address(sibling))==4e16 && b.balanceOf(address(sibling))==2680000,"sibling balances");
        require(sibling.nonces(trader)==0 && sibling.lifetimeFees()==0,"sibling accounting");
        require(a.balanceOf(oldPool)==9e18 && b.balanceOf(oldPool)==8e9,"legacy pool");
        require(a.balanceOf(address(80))==7e18 && b.balanceOf(address(80))==6e9,"legacy hedge");
        require(a.balanceOf(m.hedge())==0 && b.balanceOf(m.hedge())==0,"external hedge funds");
    }

    function refused(DynamicMarket.Order memory o,Inventory.Frame memory f,uint128 peak) internal {
        bytes[4] memory sig=attest(f);
        bool exitLimit=magnitude(f.infoPosition)==peak;
        if(exitLimit) vm.expectRevert("exit coverage");
        else vm.expectRevert("capacity or precision");
        m.firm(o,f,sig);
        require(!m.consumed(f.book) && m.nonces(trader)==o.nonce,"refusal mutated state");
    }

    function exercise(bool buy,uint128 size,int128 position,bool infoLow) internal returns(uint128 peak) {
        (DynamicMarket.Order memory o,)=order(buy,size);
        o.executor=keeper;
        Inventory.Frame memory f=sample(m.action(o));
        f.pricedSize=size;
        f.infoPosition=position; f.readPosition=position;
        uint256 next=buy ? m.x()-size : m.x()+size;
        peak=need(position,m.x(),next);
        // 67 micro-USD millions * 1.005, then margin + volatility + cost.
        uint128 minimum=uint128((uint256(peak)*67335000*2003+1e22-1)/1e22);
        require(minimum>1 && peak>1);
        if(infoLow) f.freeInfo=minimum-1;
        else f.freeRead=minimum-1;
        refused(o,f,peak);
        if(infoLow) f.freeInfo=minimum;
        else f.freeRead=minimum;
        f.hedgeDepth=peak-1;
        refused(o,f,peak);
        f.hedgeDepth=peak;
        f.bidDepth=peak;
        f.askDepth=peak;
        bytes[4] memory sig=attest(f);
        (Inventory.Quote memory q,bytes32 digest)=m.firm(o,f,sig);
        uint256 cash=m.y();
        uint256 paid=m.lifetimeFees();
        uint256 w=a.balanceOf(trader);
        uint256 u=b.balanceOf(trader);
        bytes memory consent=sign(5,digest);
        vm.prank(keeper);
        m.settle(o,f,sig,consent);
        require(m.y()==(buy ? cash+q.input : cash-q.output) && m.x()==next,"reserve deltas");
        require(m.lifetimeFees()==paid+q.poolFee && q.poolFee==uint256(size)*67e6/1e21,"pool fee");
        require(m.consumed(f.book) && m.nonces(trader)==o.nonce+1,"completion");
        if(buy) require(a.balanceOf(trader)==w+size && b.balanceOf(trader)+q.input+o.executorFee==u,"buy");
        else require(a.balanceOf(trader)+size+o.executorFee==w && b.balanceOf(trader)==u+q.output,"sell");
        conservation();
    }

    function testFuzzSegregatedLifecycle(uint16 k,int16 lots,uint16 fraction,bool infoLow,bool buyFirst) public {
        uint128 scale=uint128(k%1000)+1;
        uint128 size=1e15*scale;
        seed(40*size);
        // Signed position ranges from a fully offset spot to a long of equal size.
        int128 p=int128(lots%41)*int128(size);
        exercise(buyFirst,size,p,infoLow);
        uint128 peak=exercise(!buyFirst,size,p,!infoLow);
        require(a.balanceOf(keeper)==2 && b.balanceOf(keeper)==2,"executor split");
        require(m.x()==40*size && m.y()>2680000*scale,"round trip");
        uint256 x=m.x(); uint256 y=m.y(); uint256 supply=m.totalSupply();
        uint256 part=supply*((fraction%9999)+1)/10000;
        m.transfer(lp,part);
        m.halt(true);
        uint256 rev=m.capitalRevision();
        vm.prank(lp);
        (uint256 u,uint256 v)=m.exit(part,1,1,rev,DEAD);
        require(u==x*part/supply && v==y*part/supply && a.balanceOf(lp)==u && b.balanceOf(lp)==v,"partial");
        require(magnitude(int256(p)+int256(m.x()))<=peak,"partial cover");
        (uint256 i,uint256 j)=m.exit(supply-part,1,1,m.capitalRevision(),DEAD);
        require(u+i==x && v+j==y && m.totalSupply()==0 && m.x()==0 && m.y()==0,"full exit");
        require(magnitude(p)<=peak,"full exit cover");
        require(a.balanceOf(keeper)==2 && b.balanceOf(keeper)==2,"no fee sweep");
        conservation();
    }

    function testRejectReuseOfEitherHedge() public {
        for(uint256 i;i<excluded.length;i++){
            roles[3]=excluded[i];
            vm.expectRevert("hedge reuse");
            new SignedMainnetPropAMM(roles,excluded,policy,2000,1,15,keeper);
        }
        conservation();
    }
}
