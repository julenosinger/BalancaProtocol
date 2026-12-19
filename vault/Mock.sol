// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
contract Mock is ERC20 {
    uint8 immutable digits;
    address hook;
    bytes payload;
    constructor(uint8 d) ERC20("Local test token","MOCK"){ digits=d;_mint(msg.sender,10**30); }
    function decimals() public view override returns(uint8){return digits;}
    function setHook(address t,bytes calldata data) external {hook=t;payload=data;}
    function _update(address f,address t,uint256 n) internal override {
        super._update(f,t,n);
        if(hook!=address(0)){(bool ok,)=hook.call(payload);require(ok,"callback blocked");}
    }
}
