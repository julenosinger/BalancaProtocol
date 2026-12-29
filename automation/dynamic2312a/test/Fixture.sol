// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {DynamicMarket} from "../src/DynamicMarket.sol";
import {Inventory} from "../src/Inventory.sol";

interface Vm {
    function chainId(uint256) external;
    function etch(address,bytes calldata) external;
    function addr(uint256) external returns(address);
    function sign(uint256,bytes32) external returns(uint8,bytes32,bytes32);
    function warp(uint256) external;
    function prank(address) external;
    function expectRevert() external;
    function expectRevert(bytes calldata) external;
}

contract LocalAsset is ERC20 {
    uint8 immutable d;
    address public callback;
    bool public reentered;
    constructor(uint8 precision) ERC20("Test","TEST") {d=precision;}
    function decimals() public view override returns(uint8){return d;}
    function mint(address user,uint256 value) external {_mint(user,value);}
    function hook(address target) external {callback=target;}
    function _update(address a,address b,uint256 v) internal override {
        if(callback!=address(0)) {
            (bool ok,)=callback.call(abi.encodeCall(DynamicMarket.cancel,(0)));
            if(ok) reentered=true;
        }
        super._update(a,b,v);
    }
}

contract Reference {
    function account() external pure returns(address){return address(80);}
    function hedgeMandate() external view returns(address){return address(this);}
}

contract LocalArb {
    function arbChainID() external view returns(uint256) {return block.chainid;}
    function arbBlockNumber() external pure returns(uint256) {return 42;}
    function arbBlockHash(uint256 h) external pure returns(bytes32) {return bytes32(h);}
}

abstract contract Fixture {
    Vm constant vm=Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    LocalAsset a=LocalAsset(0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234);
    LocalAsset b=LocalAsset(0x7D29d8047B905000459c0E80c34a26CeedcB47b2);
    DynamicMarket m;
    address trader;
    address lp=address(0xf00d);
    address[8] roles;
    address[] excluded;
    uint64 constant DEAD=100015;

    function setUp() public virtual {
        vm.chainId(99801);
        vm.warp(100000);
        vm.etch(0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC,address(new Reference()).code);
        vm.etch(address(100),address(new LocalArb()).code);
        vm.etch(address(a),address(new LocalAsset(18)).code);
        vm.etch(address(b),address(new LocalAsset(6)).code);
        roles=[address(a),address(b),address(this),address(88),vm.addr(1),vm.addr(2),vm.addr(3),vm.addr(4)];
        excluded.push(address(80));
        m=new DynamicMarket(roles,excluded);
        trader=vm.addr(5);
        fund(lp);
        fund(address(this));
        fund(trader);
        add(address(this),4e16,2680000);
    }

    function fund(address who) internal {
        a.mint(who,100000e18);
        b.mint(who,10000000e6);
        vm.prank(who);a.approve(address(m),type(uint256).max);
        vm.prank(who);b.approve(address(m),type(uint256).max);
    }

    function frame(bytes32 action) internal view returns(Inventory.Frame memory f) {
        f.action=action;
        f.revision=m.revision();
        f.observed=100000;
        f.validUntil=DEAD;
        f.height=41;
        f.anchor=bytes32(uint256(41));
        f.sourceChain=998;
        f.asset=135;
        f.first=m.lastSource()+1;
        f.second=f.first+1;
        f.infoBlock=bytes32(uint256(f.first));
        f.readBlock=bytes32(uint256(f.second));
        f.candles=keccak256("six closed samples");
        f.book=keccak256(abi.encode(f.second,"fixture book"));
        f.bestBid=67e6;
        f.bestAsk=67e6;
        f.oracle=67e6;
        f.bid=67e6;
        f.ask=67e6;
        f.bidDepth=1000e18;
        f.askDepth=1000e18;
        f.hedgeDepth=1000e18;
        f.infoPosition=0;
        f.readPosition=f.infoPosition;
        f.freeInfo=100000e6;
        f.freeRead=f.freeInfo;
        f.marginBps=2000;
        f.volatilityBps=2;
        f.costBps=1;
    }

    function sign(uint256 key,bytes32 d) internal returns(bytes memory) {
        (uint8 v,bytes32 r,bytes32 s)=vm.sign(key,d);
        return abi.encodePacked(r,s,v);
    }

    function attest(Inventory.Frame memory f) internal returns(bytes[4] memory sig) {
        bytes32 prev;
        for(uint8 i;i<4;++i) {
            prev=m.digest(i,keccak256(abi.encode(f)),prev);
            sig[i]=sign(i+1,prev);
        }
    }

    function add(address who,uint128 amount,uint128 cash) internal returns(uint256) {
        Inventory.Frame memory f=frame(m.JOIN());
        bytes[4] memory sig=attest(f);
        vm.prank(who);
        return m.join(amount,cash,1,DEAD,f,sig);
    }

    function order(bool buy,uint128 size) internal view returns(DynamicMarket.Order memory o,Inventory.Frame memory f) {
        o=DynamicMarket.Order(trader,address(this),buy,size,type(uint128).max,1,type(uint128).max,2,m.nonces(trader),DEAD);
        f=frame(m.action(o));
        f.pricedSize=size;
    }

    function trade(bool buy,uint128 size) internal {
        (DynamicMarket.Order memory o,Inventory.Frame memory f)=order(buy,size);
        bytes[4] memory sig=attest(f);
        (Inventory.Quote memory q,bytes32 intent)=m.firm(o,f,sig);
        uint256 beforeIn=buy?b.balanceOf(trader):a.balanceOf(trader);
        uint256 beforeOut=buy?a.balanceOf(trader):b.balanceOf(trader);
        uint256 fees=m.lifetimeFees();
        m.settle(o,f,sig,sign(5,intent));
        require(beforeIn-(buy?b.balanceOf(trader):a.balanceOf(trader))==q.input+o.executorFee);
        require((buy?a.balanceOf(trader):b.balanceOf(trader))-beforeOut==q.output);
        require(m.lifetimeFees()==fees+q.poolFee&&m.nonces(trader)==o.nonce+1);
        require(buy?q.input<=q.bookBound:q.output>=q.bookBound);
        require(m.x()==a.balanceOf(address(m))&&m.y()==b.balanceOf(address(m)));
    }
}
