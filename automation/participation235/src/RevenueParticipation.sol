// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {Participation} from "./Participation.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice Unreleased separate vault. Principal cannot be sent to the market.
/// Only explicitly funded, already realized revenue vests. No claims on V5 fees.
/// Incoming and outgoing units receive no share of earlier or later periods.
contract RevenueParticipation is Participation {
    using SafeERC20 for IERC20;

    address public immutable distributor;
    uint256 private constant SCALE = 1e27;
    uint256 public funded;
    uint256 public paid;
    uint256 public index;
    uint256 public start;
    uint256 public end;
    uint256 public amount;
    uint256 public accounted;
    mapping(address => uint256) public last;
    mapping(address => uint256) public credit;
    mapping(address => uint256) private remainder;
    event Revenue(uint256 amount, uint256 end);
    event Collected(address indexed account, uint256 amount);

    constructor(IERC20 a, IERC20 b, address source) Participation(a, b) {
        require(source != address(0) && source != address(this), "source");
        distributor = source;
    }
    function _accrue(address owner) internal override {
        uint256 vested = block.timestamp >= end ? amount : Math.mulDiv(amount, block.timestamp-start, end-start);
        if (supply != 0) index += Math.mulDiv(vested-accounted, SCALE, supply);
        // No supply or index dust remains locked, never assigned to a later join.
        accounted = vested;
        uint256 delta = index-last[owner];
        uint256 fraction = remainder[owner] + mulmod(units[owner], delta, SCALE);
        credit[owner] += Math.mulDiv(units[owner], delta, SCALE) + fraction/SCALE;
        remainder[owner] = fraction % SCALE;
        last[owner] = index;
        require(quote.balanceOf(address(this)) >= quoteAssets + funded - paid, "impaired");
    }
    function distribute(uint128 revenue, uint64 secondsToVest) external nonReentrant {
        require(msg.sender == distributor && revenue != 0 && supply != 0, "distribution");
        require(block.timestamp >= end && secondsToVest >= 1 days, "period");
        _accrue(msg.sender);
        uint256 beforeBalance = quote.balanceOf(address(this));
        uint256 sourceBalance = quote.balanceOf(msg.sender);
        quote.safeTransferFrom(msg.sender, address(this), revenue);
        require(quote.balanceOf(address(this)) == beforeBalance+revenue &&
            quote.balanceOf(msg.sender) == sourceBalance-revenue, "unsupported");
        start = block.timestamp;
        end = start+secondsToVest;
        amount = revenue;
        accounted = 0;
        funded += revenue;
        emit Revenue(revenue,end);
    }
    function collect() external nonReentrant {
        _accrue(msg.sender);
        uint256 n = credit[msg.sender];
        require(n != 0 && paid+n <= funded, "no revenue");
        credit[msg.sender] = 0;
        paid += n;
        uint256 beforeBalance = quote.balanceOf(address(this));
        uint256 wallet = quote.balanceOf(msg.sender);
        quote.safeTransfer(msg.sender,n);
        require(quote.balanceOf(address(this)) == beforeBalance-n && quote.balanceOf(msg.sender) == wallet+n, "unsupported");
        emit Collected(msg.sender,n);
    }
}
