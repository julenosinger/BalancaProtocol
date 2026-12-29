// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {Fixture} from "./Fixture.sol";

contract Operations is Fixture {
    function step(uint8 op,uint32 amount) external {
        uint128 dx=1e14+uint128(amount%1000)*1e12;
        if(op%4==0) add(lp,dx,2e6);
        else if(op%4==1) {
            uint256 s=m.balanceOf(lp);
            if(s==0) return;
            uint256 rev=m.capitalRevision();
            vm.prank(lp);m.exit(amount%2==0||s==1?s:s/2,0,0,rev,DEAD);
        } else {
            bool buy=op%4==2;
            if(m.indicative(frame(0),buy,dx).input!=0) trade(buy,dx);
        }
    }
    function accounting() external view {
        require(m.x()==a.balanceOf(address(m))&&m.y()==b.balanceOf(address(m)));
        require(m.totalSupply()==m.balanceOf(lp)+m.balanceOf(address(this)));
        (uint256 x0,uint256 y0)=m.previewExit(m.balanceOf(address(this)));
        uint256 s=m.balanceOf(lp);
        if(s!=0) {
            (uint256 x1,uint256 y1)=m.previewExit(s);
            x0+=x1;
            y0+=y1;
        }
        require(x0<=m.x()&&y0<=m.y()&&m.x()-x0<=1&&m.y()-y0<=1);
        require(a.totalSupply()==a.balanceOf(trader)+a.balanceOf(address(this))+a.balanceOf(lp)+m.x());
        require(b.totalSupply()==b.balanceOf(trader)+b.balanceOf(address(this))+b.balanceOf(lp)+m.y());
    }
}

contract AccountingTest {
    Operations internal driver;
    function setUp() public {
        driver=new Operations();
        driver.setUp();
    }
    function targetContracts() external view returns(address[] memory list) {
        list=new address[](1);
        list[0]=address(driver);
    }
    struct Selector {address addr; bytes4[] selectors;}
    function targetSelectors() external view returns(Selector[] memory list) {
        list=new Selector[](1);
        list[0].addr=address(driver);
        list[0].selectors=new bytes4[](1);
        list[0].selectors[0]=Operations.step.selector;
    }
    function invariant_CashSupplyAndClaims() public view {driver.accounting();}
}
