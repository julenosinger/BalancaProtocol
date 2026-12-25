// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Isolated two-asset custody experiment. No call path to the PropAMM,
/// no manager, transferable claims or access to any Treasury inventory.
/// Only for independently verified exact-transfer, non-rebasing assets.
contract Participation is ReentrancyGuard {
    using SafeERC20 for IERC20;
    IERC20 public immutable base;
    IERC20 public immutable quote;
    uint256 public baseAssets;
    uint256 public quoteAssets;
    uint256 public supply;
    mapping(address => uint256) public units;
    event Joined(address indexed user, uint256 shares, uint256 amount0, uint256 amount1);
    event Exited(address indexed user, uint256 shares, uint256 amount0, uint256 amount1);

    constructor(IERC20 a, IERC20 b) {
        require(a != b && address(a).code.length != 0 && address(b).code.length != 0, "assets");
        base = a;
        quote = b;
    }

    // Account only explicit joins. Unsolicited transfers cannot change the exchange ratio.
    function previewJoin(uint128 max0, uint128 max1) public view returns (uint256 n, uint256 a, uint256 b) {
        if (supply == 0) return (Math.sqrt(uint256(max0) * max1), max0, max1);
        n = Math.min(Math.mulDiv(max0, supply, baseAssets), Math.mulDiv(max1, supply, quoteAssets));
        a = Math.mulDiv(n, baseAssets, supply, Math.Rounding.Ceil);
        b = Math.mulDiv(n, quoteAssets, supply, Math.Rounding.Ceil);
    }

    function previewExit(uint256 n) public view returns (uint256 a, uint256 b) {
        require(n > 0 && n <= supply, "size");
        return (Math.mulDiv(n, baseAssets, supply), Math.mulDiv(n, quoteAssets, supply));
    }

    function move(IERC20 token, uint256 n, bool deposit) private {
        uint256 initial = token.balanceOf(address(this));
        uint256 wallet = token.balanceOf(msg.sender);
        if (deposit) token.safeTransferFrom(msg.sender, address(this), n);
        else token.safeTransfer(msg.sender, n);
        require(token.balanceOf(address(this)) == (deposit ? initial + n : initial - n), "vault delta");
        require(token.balanceOf(msg.sender) == (deposit ? wallet - n : wallet + n), "wallet delta");
    }

    // Extension point for the isolated revenue ledger. Settle old units
    // before changing ownership. No external callback or fund management.
    function _accrue(address) internal virtual {}

    function join(uint128 max0, uint128 max1, uint256 minUnits, uint256 deadline) external nonReentrant {
        (uint256 n, uint256 a, uint256 b) = previewJoin(max0, max1);
        require(block.timestamp <= deadline && minUnits > 0 && n >= minUnits && a <= max0 && b <= max1, "bounds");
        require(base.balanceOf(address(this)) >= baseAssets && quote.balanceOf(address(this)) >= quoteAssets, "deficit");
        _accrue(msg.sender);
        move(base, a, true);
        move(quote, b, true);
        baseAssets += a;
        quoteAssets += b;
        supply += n;
        units[msg.sender] += n;
        emit Joined(msg.sender, n, a, b);
    }

    function exit(uint256 n, uint256 min0, uint256 min1, uint256 deadline) external nonReentrant {
        require(block.timestamp <= deadline && units[msg.sender] >= n, "not owner");
        require(base.balanceOf(address(this)) >= baseAssets && quote.balanceOf(address(this)) >= quoteAssets, "deficit");
        (uint256 a, uint256 b) = previewExit(n);
        require(a >= min0 && b >= min1 && (a != 0 || b != 0), "minimum");
        _accrue(msg.sender);
        units[msg.sender] -= n;
        supply -= n;
        baseAssets -= a;
        quoteAssets -= b;
        if (a > 0) move(base, a, false);
        if (b > 0) move(quote, b, false);
        emit Exited(msg.sender, n, a, b);
    }
}
