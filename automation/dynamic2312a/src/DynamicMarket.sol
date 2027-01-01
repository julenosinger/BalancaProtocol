// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {IERC1271} from "@openzeppelin/contracts/interfaces/IERC1271.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Inventory} from "./Inventory.sol";
import {ShareVault} from "./ShareVault.sol";

// The verifying contract, custodian, LP token and sole allowance spender are this market.
contract DynamicMarket is ShareVault {
    struct Order {
        address owner;
        address executor;
        bool buy;
        uint128 size;
        uint256 maxIn;
        uint256 minOut;
        uint256 maxPoolFee;
        uint256 executorFee;
        uint256 nonce;
        uint64 deadline;
    }
    bytes32 constant ORDER=keccak256("Order(address owner,address executor,bool buy,uint128 size,uint256 maxIn,uint256 minOut,uint256 maxPoolFee,uint256 executorFee,uint256 nonce,uint64 deadline,bytes32 frame)");
    mapping(address=>uint256) public nonces;
    mapping(bytes32=>bool) public consumed;
    event Settled(bytes32 indexed intent,address indexed owner,uint256 indexed nonce,bool buy,uint256 input,
        uint256 output,uint256 poolFee,uint256 executorFee,uint256 revision);
    event Cancelled(address indexed owner,uint256 nonce);

    constructor(address[8] memory roles,address[] memory excluded) ShareVault(roles,excluded) {}

    // One eth_call at a pinned block instead of separate balance, allowance and risk snapshots.
    struct AccountState {
        bytes32 id;
        address token0;
        address token1;
        uint256 reserve0;
        uint256 reserve1;
        uint256 supply;
        uint256 shares;
        uint256 fees;
        uint256 rev;
        uint256 capital;
        uint256 nonce;
        bool stopped;
        uint256 amount0;
        uint256 amount1;
        uint256 approved0;
        uint256 approved1;
    }
    function accountState(address who) external view returns(AccountState memory s){
        s.id=market;s.token0=address(base);s.token1=address(usd);
        s.reserve0=x;s.reserve1=y;s.supply=totalSupply();s.shares=balanceOf(who);
        s.fees=lifetimeFees;s.rev=revision;s.capital=capitalRevision;
        s.nonce=nonces[who];s.stopped=paused;
        s.amount0=base.balanceOf(who);s.amount1=usd.balanceOf(who);
        s.approved0=base.allowance(who,address(this));s.approved1=usd.allowance(who,address(this));
    }

    function cancel(uint256 nonce) external nonReentrant {
        require(nonces[msg.sender]==nonce,"nonce");
        ++nonces[msg.sender];
        emit Cancelled(msg.sender,nonce);
    }

    function action(Order calldata o) public pure returns(bytes32) {
        return keccak256(abi.encode(o));
    }

    function commitment(Order calldata o,bytes32 frame) public view returns(bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(ORDER,o,frame)));
    }

    function state(uint128 price) external view returns(uint256 target,int256 skew) {
        require(price!=0,"price");
        return Inventory.inventory(x,y,price);
    }

    // Indicative only. firm() and settle() verify exactly the same evidence and constraints.
    function indicative(Inventory.Frame calldata f,bool buy,uint128 size) public view returns(Inventory.Quote memory) {
        return Inventory.quote(x,y,f,buy,size);
    }

    function _admit(Order calldata) internal view virtual {}

    function firm(Order calldata o,Inventory.Frame calldata f,bytes[4] calldata signatures)
        public view returns(Inventory.Quote memory q,bytes32 intent)
    {
        require(o.owner!=address(0)&&o.owner!=address(this)&&o.executor!=address(0)&&o.executor!=address(this)
            &&(o.owner!=o.executor||o.executorFee==0),"parties");
        require(o.nonce==nonces[o.owner]&&o.deadline>=block.timestamp&&o.deadline<=f.validUntil,"order");
        bytes32 frame=_verify(f,signatures,action(o));
        _admit(o);
        require(o.size!=0&&f.pricedSize==o.size,"size basis");
        require(!consumed[f.book],"book spent");
        _backed();
        q=indicative(f,o.buy,o.size);
        require(q.input!=0&&q.output!=0&&o.minOut!=0,"capacity or precision");
        require(q.input+o.executorFee<=o.maxIn&&q.output>=o.minOut&&q.poolFee<=o.maxPoolFee,"limits");
        intent=commitment(o,frame);
    }

    function settle(Order calldata o,Inventory.Frame calldata f,bytes[4] calldata signatures,
        bytes calldata consent) external nonReentrant
    {
        require(msg.sender==o.executor,"executor");
        (Inventory.Quote memory q,bytes32 intent)=firm(o,f,signatures);
        if(o.owner.code.length==0) require(ECDSA.recover(intent,consent)==o.owner,"consent");
        else require(IERC1271(o.owner).isValidSignature(intent,consent)==IERC1271.isValidSignature.selector,"wallet");
        consumed[f.book]=true;
        ++capitalRevision;
        ++nonces[o.owner];
        ++revision;
        lastSource=f.second;
        lifetimeFees+=q.poolFee;
        IERC20 input=o.buy?usd:base;
        IERC20 output=o.buy?base:usd;
        if(o.buy) {x-=q.output;y+=q.input;}
        else {x+=q.input;y-=q.output;}
        _move(input,o.owner,address(this),q.input);
        _move(input,o.owner,o.executor,o.executorFee);
        _move(output,address(this),o.owner,q.output);
        _backed();
        emit Settled(intent,o.owner,o.nonce,o.buy,q.input,q.output,q.poolFee,o.executorFee,revision);
    }
}
