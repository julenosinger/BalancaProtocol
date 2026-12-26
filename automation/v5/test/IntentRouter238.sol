// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

// Isolated prototype. No deployment, public route, relayer or live allowance.
// One immutable owner per adapter so each V5 order has one possible beneficiary.
import {AtomicAMM} from "../src/AtomicAMM.sol";
import {AtomicProofs as P} from "../src/AtomicProofs.sol";
import {IERC20, SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract IntentRouter238 is EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;
    struct Intent {
        address trader;
        address receiver;
        address market;
        address tokenIn;
        address tokenOut;
        bool buy;
        uint128 size;
        uint128 maxIn;
        uint128 minOut;
        uint128 maxFeeUSDC;
        uint256 nonce;
        uint64 expires;
    }
    bytes32 constant TYPEHASH = keccak256("Intent(address trader,address receiver,address market,address tokenIn,address tokenOut,bool buy,uint128 size,uint128 maxIn,uint128 minOut,uint128 maxFeeUSDC,uint256 nonce,uint64 expires)");
    address public immutable owner;
    AtomicAMM public immutable pool;
    uint256 public next;
    event Cancelled(uint256 indexed nonce);
    event Filled(bytes32 indexed authorization, bytes32 indexed id, uint256 spent, uint256 received, uint256 fee);

    constructor(address trader, AtomicAMM market) EIP712("PROMMX isolated execution", "1") {
        require(trader != address(0) && address(market).code.length != 0, "config");
        owner = trader;
        pool = market;
    }

    function digest(Intent calldata i) public view returns (bytes32) {
        // All members are static ABI types.
        return _hashTypedDataV4(keccak256(abi.encode(TYPEHASH, i)));
    }

    function cancel(uint256 nonce) external nonReentrant {
        require(msg.sender == owner && nonce == next, "cancel");
        next++;
        emit Cancelled(nonce);
    }

    function fees() private view returns (uint128 value) {
        (,,,value) = pool.ledger(pool.usd());
    }

    // Caller pays gas. No compensation, variable targets, custody or arbitrary calls.
    function execute(Intent calldata i, bytes calldata consent, P.Order calldata o, P.Pair calldata p,
                     P.Prices calldata m, bytes[4] calldata signatures) external nonReentrant {
        require(next == i.nonce && block.timestamp <= i.expires && o.deadline <= i.expires, "inactive");
        require(i.trader == owner && i.receiver == owner && i.market == address(pool), "party");
        require(i.tokenIn == (i.buy ? pool.usd() : pool.base()) &&
                i.tokenOut == (i.buy ? pool.base() : pool.usd()), "tokens");
        require(o.trader == address(this) && o.size == i.size && o.buy == i.buy &&
                o.maxIn <= i.maxIn && o.minOut >= i.minOut && i.minOut != 0, "bounds");
        bytes32 authorization = digest(i);
        require(ECDSA.recover(authorization, consent) == owner, "consent");
        next++;
        IERC20 input = IERC20(i.tokenIn);
        IERC20 output = IERC20(i.tokenOut);
        uint256 prior = input.balanceOf(address(this));
        uint256 opening = output.balanceOf(address(this));
        uint256 ownerIn = input.balanceOf(owner);
        uint256 ownerOut = output.balanceOf(owner);
        uint128 feeStart = fees();
        require(input.allowance(owner, address(this)) == i.maxIn, "exact allowance");
        input.safeTransferFrom(owner, address(this), i.maxIn);
        require(input.balanceOf(address(this)) == prior + i.maxIn, "input");
        input.forceApprove(address(pool), o.maxIn);
        bytes32 id = pool.swapAtomic(o, p, m, signatures);
        input.forceApprove(address(pool), 0);
        uint128 fee = fees() - feeStart;
        uint256 refund = input.balanceOf(address(this)) - prior;
        uint256 received = output.balanceOf(address(this)) - opening;
        require(fee <= i.maxFeeUSDC && refund < i.maxIn && received >= i.minOut, "settlement");
        if (refund != 0) input.safeTransfer(owner, refund);
        output.safeTransfer(owner, received);
        require(input.balanceOf(owner) == ownerIn - i.maxIn + refund &&
                output.balanceOf(owner) == ownerOut + received &&
                input.balanceOf(address(this)) == prior && output.balanceOf(address(this)) == opening &&
                input.allowance(address(this), address(pool)) == 0 &&
                input.allowance(owner, address(this)) == 0, "delta");
        emit Filled(authorization, id, i.maxIn - refund, received, fee);
    }
}
