// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

// Test-only account on the isolated chain. No release, route or permission
// uses this code. The owner authorizes bounds first, then fresh V5 evidence
// is attached to an execution from the account that actually owns the assets.
import {AtomicBase} from "./Atomic.t.sol";
import {AtomicAMM} from "../src/AtomicAMM.sol";
import {AtomicProofs as P} from "../src/AtomicProofs.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

contract TestOnlyIntentAccount {
    address immutable owner;
    AtomicAMM immutable pool;
    bytes32 constant DOMAIN = keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 constant TYPEHASH = keccak256("Intent(address pool,bool buy,uint128 size,uint128 maxIn,uint128 minOut,uint256 nonce,uint256 version,uint256 sequence,uint64 expires)");

    constructor(address signer, AtomicAMM market) {
        owner = signer;
        pool = market;
    }
    function digest(P.Order calldata o, uint64 expires) public view returns (bytes32) {
        bytes32 domain = keccak256(abi.encode(DOMAIN,keccak256("PROMMX isolated intent"),keccak256("1"),block.chainid,address(this)));
        return MessageHashUtils.toTypedDataHash(domain,keccak256(abi.encode(TYPEHASH,address(pool),o.buy,
            o.size,o.maxIn,o.minOut,o.nonce,o.version,o.sequence,expires)));
    }
    function submit(P.Order calldata o, P.Pair calldata p, P.Prices calldata m, bytes[4] calldata sig,
                    uint64 expires, bytes calldata consent) external {
        require(o.trader == address(this) && o.deadline <= expires && block.timestamp <= expires, "intent expired");
        require(ECDSA.recover(digest(o,expires),consent)==owner, "terms");
        pool.swapAtomic(o,p,m,sig);
    }
}

contract HumanWindowTest is AtomicBase {
    // The fixture exposes only local testing accounts. It never selects a fork.
    function delayed(bool buy, uint64 secondsReading) internal {
        prepare(buy,Q);
        uint64 until = uint64(block.timestamp + 180);
        TestOnlyIntentAccount account = new TestOnlyIntentAccount(vm.addr(91),v);
        vm.etch(trader,address(account).code);
        account=TestOnlyIntentAccount(trader);
        bytes32 reviewed=account.digest(o,until);
        vm.warp(block.timestamp + secondsReading);
        bytes memory consent=sign(91,reviewed);
        // The initial order cannot be submitted at this time. Fresh data,
        // four new signatures and all V5 checks are mandatory.
        prepare(buy,Q);
        o.deadline = uint64(block.timestamp + 18);
        seal();
        vm.warp(block.timestamp+3);
        require(account.digest(o,until)==reviewed);
        account.submit(o,p,m,sig,until,consent);
        require(v.nonces(trader)==1 && h.sequence()==2);
        vm.expectRevert(bytes("version"));
        account.submit(o,p,m,sig,until,consent);
        solvent();
    }
    function testBuyWith60SecondOwnerDecision() public {delayed(true,60);}
    function testSaleWith120SecondOwnerDecision() public {delayed(false,120);}
    function testMaterialChangeAfterOwnerReview() public {
        uint64 until=uint64(block.timestamp+180);
        TestOnlyIntentAccount account=new TestOnlyIntentAccount(vm.addr(91),v);
        vm.etch(trader,address(account).code);
        account=TestOnlyIntentAccount(trader);
        bytes memory consent=sign(91,account.digest(o,until));
        prepare(false,Q);
        seal();
        vm.expectRevert(bytes("terms"));
        account.submit(o,p,m,sig,until,consent);
        require(v.nonces(trader)==0);
    }
    function testPlainWallet60SecondsWithOldEvidenceCannotSettle() public {
        o.deadline=uint64(block.timestamp+18);
        seal();
        vm.warp(block.timestamp+60);
        reject("deadline");
    }
    function testActualV5DeadlinesAndFinalInclusion() public {
        o.deadline=uint64(block.timestamp+18);
        seal();
        vm.warp(block.timestamp+15);
        execute();
        require(v.nonces(trader)==1);
        solvent();
    }
    function testThirtySecondsAfterSealRevertsWithoutTransfers() public {
        o.deadline=uint64(block.timestamp+18);
        seal();
        vm.warp(block.timestamp+30);
        reject("deadline");
    }
}

interface SnapshotVM {
    function snapshotState() external returns (uint256);
    function revertToState(uint256) external returns (bool);
}

// All calls use the local Solidity fixture. No public RPC, token or wallet.
// A balance delta from an isolated dry run supplies the exact debit, including
// the USDC fee and rounding. Restore the entire state before each experiment.
contract InclusionMatrixTest is AtomicBase {
    function scenario(bool buy, bool needsApproval, uint256 secondsHeld) private {
        prepare(buy, Q);
        o.deadline = uint64(block.timestamp + 18);
        seal();
        SnapshotVM snaps = SnapshotVM(address(vm));
        uint256 point = snaps.snapshotState();
        uint256 beforeInput = buy ? usd.balanceOf(trader) : base.balanceOf(trader);
        execute();
        uint256 debit = beforeInput - (buy ? usd.balanceOf(trader) : base.balanceOf(trader));
        require(snaps.revertToState(point) && debit > 0);
        o.maxIn = uint128(debit);
        seal();
        vm.prank(trader);
        if (buy) usd.approve(address(v), needsApproval ? 0 : debit);
        else base.approve(address(v), needsApproval ? 0 : debit);
        if (needsApproval) {
            reject("");
            // A distinct ERC-20 approval never consumes the market nonce.
            vm.prank(trader);
            if (buy) usd.approve(address(v), debit);
            else base.approve(address(v), debit);
            require(v.nonces(trader) == 0);
        }
        require((buy ? usd.allowance(trader,address(v)) : base.allowance(trader,address(v))) == debit);
        // Confirmation in an external wallet and the subsequent block are separate.
        vm.warp(block.timestamp + secondsHeld);
        vm.warp(block.timestamp + 2);
        if (secondsHeld + 2 > 18) {
            reject("deadline");
            require((buy ? usd.allowance(trader,address(v)) : base.allowance(trader,address(v))) == debit);
        } else {
            execute();
            require((buy ? usd.allowance(trader,address(v)) : base.allowance(trader,address(v))) == 0);
            require(v.nonces(trader) == 1);
            reject("version");
        }
        solvent();
    }
    function testBuyExistingAllowanceWallet0s() public { scenario(true,false,0); }
    function testBuyExistingAllowanceWallet5s() public { scenario(true,false,5); }
    function testBuyExistingAllowanceWallet15s() public { scenario(true,false,15); }
    function testBuyExistingAllowanceWallet30s() public { scenario(true,false,30); }
    function testBuyExistingAllowanceWallet60s() public { scenario(true,false,60); }
    function testBuyFollowingApprovalWallet0s() public { scenario(true,true,0); }
    function testBuyFollowingApprovalWallet5s() public { scenario(true,true,5); }
    function testBuyFollowingApprovalWallet15s() public { scenario(true,true,15); }
    function testBuyFollowingApprovalWallet30s() public { scenario(true,true,30); }
    function testBuyFollowingApprovalWallet60s() public { scenario(true,true,60); }
    function testSellExistingAllowanceWallet0s() public { scenario(false,false,0); }
    function testSellExistingAllowanceWallet5s() public { scenario(false,false,5); }
    function testSellExistingAllowanceWallet15s() public { scenario(false,false,15); }
    function testSellExistingAllowanceWallet30s() public { scenario(false,false,30); }
    function testSellExistingAllowanceWallet60s() public { scenario(false,false,60); }
    function testSellFollowingApprovalWallet0s() public { scenario(false,true,0); }
    function testSellFollowingApprovalWallet5s() public { scenario(false,true,5); }
    function testSellFollowingApprovalWallet15s() public { scenario(false,true,15); }
    function testSellFollowingApprovalWallet30s() public { scenario(false,true,30); }
    function testSellFollowingApprovalWallet60s() public { scenario(false,true,60); }
}
