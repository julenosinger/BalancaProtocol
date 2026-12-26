// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {AtomicBase} from "./Atomic.t.sol";
contract AdapterVectors is AtomicBase {
    event log_named_bytes(string key, bytes val);
    event log_named_address(string key, address val);
    function capture(bool buy, string memory name) private {
        prepare(buy,Q);
        o.deadline=uint64(block.timestamp+18);
        seal();
        uint256 beforeBalance=buy?usd.balanceOf(trader):base.balanceOf(trader);
        bytes memory data=abi.encodeCall(v.swapAtomic,(o,p,m,sig));
        execute();
        solvent();
        uint256 spent=beforeBalance-(buy?usd.balanceOf(trader):base.balanceOf(trader));
        emit log_named_address(string.concat(name,"-swap-address"),address(v));
        emit log_named_address(string.concat(name,"-approve-address"),buy?address(usd):address(base));
        emit log_named_bytes(string.concat(name,"-swap"),data);
        emit log_named_bytes(string.concat(name,"-approve"),abi.encodeWithSignature("approve(address,uint256)",address(v),spent));
    }
    function testSellVector() external {capture(false,"isolated-sell");}
    function testBuyVector() external {capture(true,"isolated-buy");}
}
