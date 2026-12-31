// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {SignedTest} from "./Signed.t.sol";
import {Inventory} from "../src/Inventory.sol";
import {DynamicMarket} from "../src/DynamicMarket.sol";

contract SignedExposureTest is SignedTest {
    // Illustrative reserves with a synthetic $67 frame. Never a historical mark.
    function testExposureInventoryContrast() public view {
        uint256 x=91275654001571621;
        uint256 y=4449690;
        Inventory.Frame memory f=observation(0);
        f.pricedSize=1e15;
        (uint256 target,int256 skew)=Inventory.inventory(x,y,f.oracle);
        require(target==78844468791830586 && skew==1576,"NAV");
        require((x+1e15-4e16)*50/5e15>=100,"legacy");
        Inventory.Quote memory s=Inventory.quote(x,y,f,false,1e15);
        Inventory.Quote memory bq=Inventory.quote(x,y,f,true,1e15);
        require(s.capacity==21252250746268656 && bq.capacity==32859235440565783,"capacity");
        require(s.skewBps==4 && bq.skewBps==0 && s.poolFee==67 && bq.poolFee==67,"charges");
        require(s.output==66872 && s.bookBound==66665 && bq.input==67101 && bq.bookBound==67335,"book");
        f.freeRead=1;
        require(Inventory.quote(x,y,f,false,1e15).capacity==0 && Inventory.quote(x,y,f,true,1e15).capacity==0,"margin");
    }
    function testExposureSignedRoomBoundary() public {
        capital(4e16);
        (DynamicMarket.Order memory o,)=order(false,1e15);
        Inventory.Frame memory f=observation(m.action(o));
        f.pricedSize=o.size;
        f.hedgeDepth=41e15;
        bytes[4] memory sig=attest(f);
        (Inventory.Quote memory q,)=m.firm(o,f,sig);
        require(q.capacity==o.size && q.output>=q.bookBound,"exact cover");
        f.hedgeDepth-=1;
        sig=attest(f);
        vm.expectRevert("capacity or precision");
        m.firm(o,f,sig);
        o.buy=true;
        f.action=m.action(o);
        sig=attest(f);
        (q,)=m.firm(o,f,sig);
        require(q.output==o.size && q.input<=q.bookBound,"reducing buy");
        require(m.nonces(trader)==0 && !m.consumed(f.book) && m.x()==4e16 && m.y()==2680000,"view only");
    }
}
