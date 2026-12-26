// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AtomicAMM} from "./AtomicAMM.sol";
import {AtomicProofs as P} from "./AtomicProofs.sol";
import {SafeERC20, IERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {IERC1271} from "@openzeppelin/contracts/interfaces/IERC1271.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";

// All amounts are atomic units. maxIn INCLUDES the exact executor fee in tokenIn.
// maxPoolFee is in USDC. The pool already accounts for it in the trade.
struct SwapIntent {
    address owner;
    address trader;
    address receiver;
    address market;
    address tokenIn;
    address tokenOut;
    bool buy;
    uint128 size;
    uint128 maxIn;
    uint128 minOut;
    uint128 maxPoolFee;
    uint128 executorFee;
    uint256 nonce;
    uint256 marketNonce;
    uint64 validAfter;
    uint64 expires;
}

/// One immutable implementation per settlement contract. Only the factory can
/// enter its clones. No initializer, external call target, upgrade or sweep.
contract Trader239 {
    using SafeERC20 for IERC20;
    address public immutable factory;
    AtomicAMM public immutable pool;

    constructor(AtomicAMM market) {
        factory = msg.sender;
        pool = market;
    }

    function accrued() private view returns (uint128 value) {
        (,,,value) = pool.ledger(pool.usd());
    }

    function fill(
        SwapIntent calldata i, address executor, P.Order calldata order,
        P.Pair calldata pair, P.Prices calldata prices, bytes[4] calldata signatures
    ) external returns (bytes32 id, uint256 spent, uint256 received, uint128 poolFee) {
        require(msg.sender == factory && address(this) == i.trader, "factory");
        IERC20 input = IERC20(i.tokenIn);
        IERC20 output = IERC20(i.tokenOut);
        uint256 beforeIn = input.balanceOf(address(this));
        uint256 beforeOut = output.balanceOf(address(this));
        uint256 ownerIn = input.balanceOf(i.owner);
        uint256 ownerOut = output.balanceOf(i.owner);
        uint256 allowance = input.allowance(i.owner,address(this));
        require(allowance >= i.maxIn && ownerIn >= i.maxIn, "funding");
        uint128 previous = accrued();
        input.safeTransferFrom(i.owner,address(this),i.maxIn);
        require(input.balanceOf(address(this)) == beforeIn + i.maxIn, "input delta");
        input.forceApprove(address(pool),order.maxIn);
        id = pool.swapAtomic(order,pair,prices,signatures);
        input.forceApprove(address(pool),0);
        poolFee = accrued() - previous;
        uint256 refund = input.balanceOf(address(this)) - beforeIn - i.executorFee;
        spent = i.maxIn - refund;
        received = output.balanceOf(address(this)) - beforeOut;
        require(spent > i.executorFee && poolFee <= i.maxPoolFee && received >= i.minOut, "limits");
        if (i.executorFee > 0) input.safeTransfer(executor,i.executorFee);
        if (refund > 0) input.safeTransfer(i.owner,refund);
        output.safeTransfer(i.receiver,received);
        require(input.balanceOf(i.owner) == ownerIn - spent && output.balanceOf(i.receiver) == ownerOut + received, "beneficiary");
        require(input.balanceOf(address(this)) == beforeIn && output.balanceOf(address(this)) == beforeOut &&
            input.allowance(address(this),address(pool)) == 0, "residue");
        require(input.allowance(i.owner,address(this)) ==
            (allowance == type(uint256).max ? allowance : allowance - i.maxIn), "approval delta");
    }
}

/// Owner is the beneficiary. Anyone may submit a signed order, paying their
/// own gas. Transactions race at the owner's next nonce, including cancellation.
contract IntentSettlement239 is EIP712, ReentrancyGuard {
    bytes32 public constant TYPEHASH = keccak256("SwapIntent(address owner,address trader,address receiver,address market,address tokenIn,address tokenOut,bool buy,uint128 size,uint128 maxIn,uint128 minOut,uint128 maxPoolFee,uint128 executorFee,uint256 nonce,uint256 marketNonce,uint64 validAfter,uint64 expires)");
    AtomicAMM public immutable pool;
    address public immutable implementation;
    mapping(address => uint256) public nonces;
    event Cancelled(address indexed owner, uint256 indexed nonce);
    event Settled(bytes32 indexed authorization, bytes32 indexed id, address indexed owner,
        address trader, address executor, uint256 nonce, uint256 spent, uint256 received, uint128 poolFee, uint128 executorFee);

    constructor(AtomicAMM market) EIP712("PROMMX Settlement","1") {
        require(block.chainid == 99801 || block.chainid == 99901, "chain");
        require(address(market).code.length != 0 && market.base() != market.usd() &&
            market.base().code.length != 0 && market.usd().code.length != 0 &&
            address(market.proofs().vault()) == address(market), "market");
        pool = market;
        implementation = address(new Trader239(market));
    }

    function traderFor(address owner) public view returns (address) {
        return Clones.predictDeterministicAddress(implementation,bytes32(uint256(uint160(owner))));
    }

    function digest(SwapIntent calldata i) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(TYPEHASH,i)));
    }

    function cancel(uint256 nonce) external nonReentrant {
        require(nonces[msg.sender] == nonce, "nonce");
        nonces[msg.sender] = nonce + 1;
        emit Cancelled(msg.sender,nonce);
    }

    // The V5 build targets Paris. Keep OZ ECDSA for EOAs and use the IERC1271
    // interface directly for code-bearing accounts, with no EOA fallback.
    function _authorized(address owner, bytes32 auth, bytes calldata signature) private view returns (bool) {
        if (owner.code.length == 0) {
            (address recovered, ECDSA.RecoverError err,) = ECDSA.tryRecover(auth, signature);
            return err == ECDSA.RecoverError.NoError && recovered == owner;
        }
        bytes memory request = abi.encodeCall(IERC1271.isValidSignature, (auth, signature));
        bool success;
        bytes32 answer;
        // Copy at most the first ABI word even if a wallet returns huge data.
        assembly ("memory-safe") {
            success := staticcall(gas(), owner, add(request, 32), mload(request), 0, 32)
            success := and(success, iszero(lt(returndatasize(), 32)))
            answer := mload(0)
        }
        return success && answer == bytes32(IERC1271.isValidSignature.selector);
    }

    // Also usable as eth_call before soliciting the four signatures.
    function validate(SwapIntent calldata i, bytes calldata signature) public view returns (bytes32 auth) {
        require(i.owner != address(0) && i.receiver == i.owner && i.trader == traderFor(i.owner)
            && i.market == address(pool), "parties");
        require(i.tokenIn == (i.buy ? pool.usd() : pool.base()) &&
            i.tokenOut == (i.buy ? pool.base() : pool.usd()), "pair");
        require(i.size != 0 && i.size <= pool.maxSize() && i.maxIn > i.executorFee && i.minOut != 0 &&
            (i.buy ? i.minOut == i.size : i.maxIn - i.executorFee == i.size), "amount");
        require(i.validAfter <= block.timestamp && block.timestamp < i.expires &&
            uint256(i.expires) <= uint256(i.validAfter) + 600, "expiry");
        require(i.nonce == nonces[i.owner] && i.marketNonce == pool.nonces(i.trader), "nonce");
        require(!pool.paused(), "paused");
        auth = digest(i);
        // An ERC-1271 wallet can revoke consent after admission. Always check
        // the current policy from this router, including inside execute().
        require(_authorized(i.owner,auth,signature), "consent");
        IERC20 token = IERC20(i.tokenIn);
        require(token.balanceOf(i.owner) >= i.maxIn && token.allowance(i.owner,i.trader) >= i.maxIn, "funding");
    }

    function execute(SwapIntent calldata i, bytes calldata signature, P.Order calldata o,
        P.Pair calldata p, P.Prices calldata m, bytes[4] calldata proofs) external nonReentrant returns (bytes32) {
        bytes32 auth = validate(i,signature);
        require(msg.sender != i.trader && msg.sender != address(pool) &&
            (i.executorFee == 0 || msg.sender != i.owner), "executor");
        require(o.trader == i.trader && o.buy == i.buy && o.size == i.size && o.nonce == i.marketNonce &&
            o.maxIn <= i.maxIn - i.executorFee && o.minOut >= i.minOut && o.deadline <= i.expires, "order");
        require(p.info.observedAt >= i.validAfter && block.timestamp <= uint256(p.info.observedAt) + 15 &&
            block.timestamp <= uint256(p.read.observedAt) + 15 && block.timestamp <= uint256(m.feed.time) + 15, "freshness");
        nonces[i.owner] = i.nonce + 1;
        if (i.trader.code.length == 0) {
            require(Clones.cloneDeterministic(implementation,bytes32(uint256(uint160(i.owner)))) == i.trader, "create");
        }
        (bytes32 id,uint256 paid,uint256 out,uint128 fee) =
            Trader239(i.trader).fill(i,msg.sender,o,p,m,proofs);
        emit Settled(auth,id,i.owner,i.trader,msg.sender,i.nonce,paid,out,fee,i.executorFee);
        return id;
    }
}
