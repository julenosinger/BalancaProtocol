// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AtomicBase, Token} from "./Atomic.t.sol";
import {SwapIntent, IntentSettlement239 as Router} from "../src/IntentSettlement239.sol";

// Test-only wallet. Accepts an opaque variable-length proof for one digest,
// only from its designated verifier. The policy can change between calls.
contract Mock1271 {
    address immutable holder;
    Router immutable router;
    bytes32 allowed;
    bytes32 proofHash;
    uint256 mode;
    uint256 writes;
    constructor(Router r) {holder=msg.sender;router=r;}
    modifier onlyHolder() {require(msg.sender==holder);_;}
    function allow(Token t,address spender,uint256 amount,bytes32 hash,bytes memory proof) external onlyHolder {
        t.approve(spender,amount);
        allowed=hash;
        proofHash=keccak256(proof);
    }
    function policy(uint256 value) external onlyHolder {mode=value;}
    function cancel() external onlyHolder {router.cancel(router.nonces(address(this)));}
    function isValidSignature(bytes32 hash,bytes calldata signature) external returns(bytes4) {
        require(msg.sender==address(router));
        if(mode==2) revert("revoked");
        if(mode==3) {assembly ("memory-safe") {mstore(0,shl(224,0x1626ba7e)) return(0,4)}}
        if(mode==4) ++writes;
        if(mode==5) {assembly ("memory-safe") {mstore(0,add(shl(224,0x1626ba7e),1)) return(0,32)}}
        if(mode==1 || allowed!=hash || proofHash!=keccak256(signature)) return 0xffffffff;
        return 0x1626ba7e;
    }
}

contract ContractWallet239Test is AtomicBase {
    Router r;
    Mock1271 wallet;
    SwapIntent i;
    Token input;
    Token output;
    bytes proofBytes;

    function setupWallet(bool buy,bytes memory data) private {
        r = new Router(v);
        wallet = new Mock1271(r);
        address owner=address(wallet);
        input=buy?usd:base;
        output=buy?base:usd;
        proofBytes=data;
        i=SwapIntent(owner,r.traderFor(owner),owner,address(v),address(input),address(output),buy,
            Q,buy?uint128(40003):Q+3,buy?Q:30000,50,3,0,0,uint64(block.timestamp),uint64(block.timestamp+300));
        input.mint(owner,i.maxIn);
        wallet.allow(input,i.trader,i.maxIn,r.digest(i),data);
        prepare(buy,Q);
        o.trader=i.trader;
        o.nonce=0;
        o.maxIn=i.maxIn-i.executorFee;
        o.minOut=i.minOut;
        o.deadline=uint64(block.timestamp+18);
        seal();
        require(r.validate(i,data)==r.digest(i));
    }
    function fill() private {r.execute(i,proofBytes,o,p,m,sig);}
    function preserved() private view {
        require(i.trader.code.length==0 && input.allowance(i.owner,i.trader)==i.maxIn);
        require(input.balanceOf(i.owner)==i.maxIn && output.balanceOf(i.owner)==0);
        require(v.nonces(i.trader)==0 && h.sequence()==1 && !v.usedBook(m.book));
        solvent();
    }
    function success() private {
        uint256 previous=input.balanceOf(address(this));
        fill();
        require(r.nonces(i.owner)==1 && v.nonces(i.trader)==1 && h.sequence()==2);
        require(input.allowance(i.owner,i.trader)==0 && input.allowance(i.trader,address(v))==0);
        require(input.balanceOf(address(this))==previous+i.executorFee);
        require(output.balanceOf(i.owner)>=i.minOut && output.balanceOf(i.trader)==0 && input.balanceOf(i.trader)==0);
        vm.expectRevert(bytes("nonce"));
        fill();
        solvent();
    }
    function testContractSellLongSignature() public {
        setupWallet(false,abi.encode(uint256(32),bytes("quorum"),bytes("holder")));
        success();
    }
    function testContractBuyPreapprovedDigest() public {
        setupWallet(true,hex"");
        success();
    }
    function testRevocableAfterValidationAndNoMalformedResponses() public {
        setupWallet(false,hex"123456");
        for(uint256 mode=1;mode<=5;mode++){
            wallet.policy(mode);
            vm.expectRevert(bytes("consent"));
            r.execute{gas:3000000}(i,proofBytes,o,p,m,sig);
            require(r.nonces(i.owner)==0);
            preserved();
        }
        wallet.policy(0);
        success();
    }
    function testContractCancelBeforeInclusion() public {
        setupWallet(true,hex"beef");
        wallet.cancel();
        vm.expectRevert(bytes("nonce"));
        fill();
        require(r.nonces(i.owner)==1);
        preserved();
    }
    function testContractCannotReuseWrongDigestOrSigner() public {
        setupWallet(false,hex"0123");
        i.minOut--;
        vm.expectRevert(bytes("consent"));
        fill();
        i.minOut++;
        proofBytes=sign(90,r.digest(i));
        vm.expectRevert(bytes("consent"));
        fill();
        require(r.nonces(i.owner)==0);
        preserved();
    }
    function testEmptySignatureRefusedForEOA() public {
        setupWallet(false,hex"");
        i.owner=vm.addr(64);
        i.trader=r.traderFor(i.owner);
        i.receiver=i.owner;
        vm.expectRevert(bytes("consent"));
        r.validate(i,hex"");
    }
}
