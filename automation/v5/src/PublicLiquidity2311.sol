// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AtomicAMM} from "./AtomicAMM.sol";
import {IHedgeRisk} from "./generated/AtomicCore.sol";
import {AtomicMandate} from "./AtomicMandate.sol";
import {IERC20, SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// The proof domain requires a unique recovery address. No callable method,
/// delegatecall, transfer or key can initiate a rotation through this contract.
contract NoRotation2311 {
    function disabled() external pure returns (bool) { return true; }
}

/// @notice Non-transferable LP units on a NEW AtomicAMM. The pool, not this
/// controller, holds the two assets and actually prices and executes trades.
/// No external treasury deposit, fee sweep, grant of agency or arbitrary call.
/// The existing 239 market is never a target of a state-changing call.
contract PublicLiquidity2311 is ReentrancyGuard {
    using SafeERC20 for IERC20;

    address public immutable base;
    address public immutable usd;
    address public immutable guardian;
    address public witness;
    address public reconciler;
    address public reporter;
    address public verifier;
    address public immutable independentAccount;
    address internal immutable setup;
    uint128 internal immutable initialReference;
    // Preserve the original ABI and policy. The independent 2311A market returns zero.
    function HOLD() public pure virtual returns (uint256) { return 1 hours; }
    uint256 public constant MIN_BASE = 1e12;
    uint256 private constant Q = 1 << 128;
    uint256 private constant MAX = type(uint128).max;
    AtomicAMM public pool;
    AtomicMandate public mandate;
    uint256 public providers;
    uint256 public supply;
    uint256 public paidFees;
    uint256 public indexedFees;
    uint256 private feeIndex;

    struct Account {
        uint256 units;
        uint256 unlockedAt;
        uint256 debt;
        uint256 remainder;
        uint256 credit;
        uint256 claimed;
        uint256 in0;
        uint256 in1;
        uint256 out0;
        uint256 out1;
    }
    mapping(address => Account) private accounts;
    event Activated(address indexed pool, address indexed mandate, address inertRecovery);
    event Joined(address indexed user, uint256 shares, uint256 amount0, uint256 amount1);
    event Exited(address indexed user, uint256 shares, uint256 amount0, uint256 amount1, uint256 fee);
    event RevenueIndexed(uint256 increase, uint256 supply, uint256 cumulative);

    constructor(address a, address b, address stop, address w, address r, address feed, address check,
                address externalAccount, uint128 initialPrice) {
        require(
            (block.chainid == 99901 && a == 0xbA876237B0F021A6c6D852d6c26E107997cC5E81
                && b == 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65)
            || (block.chainid == 99801 && a == 0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234
                && b == 0x7D29d8047B905000459c0E80c34a26CeedcB47b2), "assets");
        require(a.code.length != 0 && b.code.length != 0 && initialPrice != 0, "asset setup");
        address[9] memory ids = [a,b,stop,w,r,feed,check,externalAccount,address(this)];
        for (uint256 i; i < ids.length; i++) {
            require(ids[i] != address(0), "zero role");
            for (uint256 j; j < i; j++) require(ids[i] != ids[j], "role overlap");
        }
        base = a;
        usd = b;
        guardian = stop;
        witness = w;
        reconciler = r;
        reporter = feed;
        verifier = check;
        independentAccount = externalAccount;
        initialReference = initialPrice;
        setup = msg.sender;
    }

    // Legacy semantics remain available to the original deployment recipe.
    function bootstrapPrice() public view virtual returns (uint128) { return initialReference; }

    function _limits(AtomicAMM v) internal virtual {
        v.setLimits(0, 1e17, 2e17, 6e16, 2e16);
    }

    /// Only after checking deployed code and immutable links against the build.
    /// No funds can enter via join() before one-time activation and live reconciliation.
    function activate(AtomicAMM v, AtomicMandate h) external nonReentrant {
        require(msg.sender == setup && address(pool) == address(0), "setup closed");
        address protectedPool = block.chainid == 99901
            ? 0xC80648b76312C2F0D8867811e0a4488F6CA001F6 : 0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC;
        require(address(v) != protectedPool, "protected market");
        if (protectedPool.code.length != 0) {
            address other = address(AtomicAMM(protectedPool).hedgeMandate());
            if (other != address(0)) require(AtomicMandate(other).account() != independentAccount, "shared hedge");
        }
        require(v.treasury() == address(this) && v.guardian() == guardian && v.revision() == 0 && v.paused()
            && v.reporter() == reporter && v.verifier() == verifier && address(v.hedgeMandate()) == address(0)
            && address(v.proofs().vault()) == address(v), "not fresh V5");
        require(v.base() == base && v.usd() == usd && v.unit() == 1 ether
            && v.maxSize() == 5e15 && v.target() == 4e16 && v.FEE() == 10, "market");
        require(address(h.vault()) == address(v) && h.account() == independentAccount
            && h.reconciler() == reconciler && h.sequence() == 0 && !h.riskConfigured(), "mandate");
        address[6] memory roles = [guardian,witness,reconciler,reporter,verifier,independentAccount];
        for (uint256 i; i < roles.length; i++) {
            require(roles[i] != address(h) && roles[i] != address(v) && roles[i] != address(v.proofs()), "reserved role");
        }
        address recovery = address(new NoRotation2311());
        for (uint256 i; i < roles.length; i++) require(roles[i] != recovery, "recovery role");
        v.setGuardians(guardian, recovery);
        _limits(v);
        h.setRisk(1e17, 5e16, 10e6, 2e16);
        v.bindMandate(IHedgeRisk(address(h)));
        h.rotateObserver(reconciler, witness);
        h.configure(address(0), 0, 0);
        v.resume();
        pool = v;
        mandate = h;
        emit Activated(address(v), address(h), recovery);
    }

    // The guardian can pause directly on V5. It cannot change ownership or terms.
    function resume() external nonReentrant {
        require(msg.sender == guardian && pool.paused(), "guardian");
        mandate.configure(address(0), 0, 0);
        pool.resume();
    }

    function sharesOf(address user) external view returns (uint256) { return accounts[user].units; }

    function _backed(address t) private view returns (bool) {
        (uint256 actual, uint256 tracked) = pool.reconcile(t);
        return actual >= tracked;
    }

    function _free() private view returns (bool) {
        (,uint128 c,uint128 d,) = pool.ledger(base);
        (,uint128 e,uint128 f,) = pool.ledger(usd);
        return c == 0 && d == 0 && e == 0 && f == 0 && mandate.active() == bytes32(0)
            && mandate.pending() == 0 && mandate.operator() == address(0) && _backed(base) && _backed(usd);
    }

    function _live() private view returns (bool) {
        return !pool.paused() && mandate.epoch() == pool.roleEpoch() && mandate.position() == 0
            && mandate.marginFresh() && mandate.margin() >= mandate.minMargin();
    }

    function _amounts() private view returns (uint256 a, uint256 b, uint256 fees) {
        (a,,,) = pool.ledger(base);
        (b,,,fees) = pool.ledger(usd);
    }

    // With a flat external account, a join must not create a risk breach.
    // Even if the threshold was crossed externally, exits remain available.
    function _capacity(uint256 reserves) private view returns (uint256) {
        uint256 ceiling = Math.min(mandate.maxResidual(),Math.min(pool.maxInventory(),pool.maxGrossExposure()));
        return ceiling > reserves ? ceiling - reserves : 0;
    }

    function state() external view returns (
        uint256 version, uint256 issued, uint256 reserves0, uint256 reserves1, uint256 fees,
        uint256 count, uint256 capacity0, uint256 capacity1, bool canJoin, bool canExit
    ) {
        if (address(pool) == address(0)) return (0,0,0,0,0,0,0,0,false,false);
        version = pool.revision();
        issued = supply;
        count = providers;
        (reserves0,reserves1,fees) = _amounts();
        capacity0 = _capacity(reserves0);
        capacity1 = MAX - reserves1;
        bool free = _free();
        canExit = free && issued != 0;
        canJoin = free && _live() && capacity0 >= MIN_BASE && capacity1 > 0
            && (issued == 0 ? bootstrapPrice() != 0 : (reserves0 != 0 && reserves1 != 0));
    }

    function totalFees() public view returns (uint256) {
        if (address(pool) == address(0)) return 0;
        (,,,uint128 fees) = pool.ledger(usd);
        return paidFees + fees;
    }

    // V5 realizes USD fees separately from principal. No external distributor
    // and no credits for donations. Never give old rounding dust to new units.
    function _index() private view returns (uint256 next, uint256 earned) {
        earned = totalFees();
        next = feeIndex;
        if (supply != 0) next += Math.mulDiv(earned - indexedFees, Q, supply);
    }

    function _credit(Account storage p, uint256 next) private view returns (uint256 credit, uint256 frac) {
        uint256 delta = next - p.debt;
        uint256 part = p.remainder + mulmod(p.units,delta,Q);
        credit = p.credit + Math.mulDiv(p.units,delta,Q) + part / Q;
        frac = part % Q;
    }

    function _update(Account storage p) private {
        (uint256 next,uint256 earned) = _index();
        if (earned != indexedFees) emit RevenueIndexed(earned - indexedFees,supply,earned);
        feeIndex = next;
        indexedFees = earned;
        (p.credit,p.remainder) = _credit(p,next);
        p.debt = next;
    }

    function _principal(uint256 n) private view returns (uint256 a, uint256 b) {
        (uint256 x,uint256 y,) = _amounts();
        a = Math.mulDiv(n,x,supply);
        b = Math.mulDiv(n,y,supply);
    }

    function position(address user) external view returns (
        uint256 shares, uint256 assets0, uint256 assets1, uint256 earned, uint256 claimed,
        uint256 deposited0, uint256 deposited1, uint256 withdrawn0, uint256 withdrawn1, uint256 unlockedAt
    ) {
        Account storage p = accounts[user];
        shares = p.units;
        if (shares != 0) {
            (assets0,assets1) = _principal(shares);
            (uint256 next,) = _index();
            (earned,) = _credit(p,next);
        }
        claimed = p.claimed;
        deposited0 = p.in0;
        deposited1 = p.in1;
        withdrawn0 = p.out0;
        withdrawn1 = p.out1;
        unlockedAt = p.unlockedAt;
    }

    function previewJoin(uint128 max0, uint128 max1)
        public view returns (uint256 shares, uint256 amount0, uint256 amount1)
    {
        (uint256 x,uint256 y,) = _amounts();
        if (supply == 0) {
            require(x == 0 && y == 0, "orphan principal");
            uint128 price = bootstrapPrice();
            require(price != 0, "opening expired");
            shares = Math.min(max0,Math.mulDiv(max1,1 ether,price));
            amount0 = shares;
            amount1 = Math.mulDiv(shares,price,1 ether,Math.Rounding.Ceil);
        } else {
            require(x != 0 && y != 0, "one sided");
            shares = Math.min(Math.mulDiv(max0,supply,x),Math.mulDiv(max1,supply,y));
            amount0 = Math.mulDiv(shares,x,supply,Math.Rounding.Ceil);
            amount1 = Math.mulDiv(shares,y,supply,Math.Rounding.Ceil);
        }
        require(amount0 >= MIN_BASE && amount1 > 0 && amount0 <= max0 && amount1 <= max1
            && shares > 0 && shares <= MAX - supply, "join size");
        require(amount0 <= _capacity(x)
            && amount1 <= MAX - y, "capacity");
    }

    function previewExit(address user,uint256 shares)
        public view returns (uint256 amount0,uint256 amount1,uint256 fee)
    {
        Account storage p = accounts[user];
        require(shares > 0 && shares <= p.units, "shares");
        (amount0,amount1) = _principal(shares);
        (uint256 next,) = _index();
        (fee,) = _credit(p,next);
        // A partial burn may never leave an immediately non-redeemable remainder.
        uint256 left = p.units - shares;
        if (left != 0) {
            (uint256 x,uint256 y,) = _amounts();
            require(left * (x - amount0) >= supply - shares
                 || left * (y - amount1) >= supply - shares, "dust remainder");
        }
    }

    function _window(uint256 version,uint256 deadline) private view {
        require(block.timestamp <= deadline && deadline <= block.timestamp + 15 minutes, "deadline");
        require(pool.revision() == version, "changed");
        require(_free(), "unavailable");
    }

    function _deposit(address asset,uint256 amount) private {
        IERC20 token = IERC20(asset);
        uint256 self = token.balanceOf(address(this));
        uint256 owner = token.balanceOf(msg.sender);
        token.safeTransferFrom(msg.sender,address(this),amount);
        require(token.balanceOf(address(this)) == self + amount
            && token.balanceOf(msg.sender) + amount == owner, "credit mismatch");
        token.forceApprove(address(pool),amount);
        pool.deposit(asset,uint128(amount));
        require(token.allowance(address(this),address(pool)) == 0
            && token.balanceOf(address(this)) == self, "deposit mismatch");
    }

    function join(uint128 max0,uint128 max1,uint256 minShares,uint256 version,uint256 deadline)
        external nonReentrant
    {
        _window(version,deadline);
        require(_live(), "risk");
        (uint256 shares,uint256 a,uint256 b) = previewJoin(max0,max1);
        require(minShares > 0 && shares >= minShares, "minimum shares");
        Account storage p = accounts[msg.sender];
        _update(p);
        _deposit(base,a);
        _deposit(usd,b);
        require(pool.revision() == version + 2 && _free() && _live(), "changed during join");
        if (p.units == 0) providers++;
        supply += shares;
        p.units += shares;
        p.in0 += a;
        p.in1 += b;
        uint256 delay = HOLD();
        p.unlockedAt = delay == 0 ? 0 : block.timestamp + delay;
        emit Joined(msg.sender,shares,a,b);
    }

    function _pay(address asset,uint256 amount,uint256 fee) private {
        if (amount == 0 && fee == 0) return;
        IERC20 token = IERC20(asset);
        uint256 self = token.balanceOf(address(this));
        uint256 owner = token.balanceOf(msg.sender);
        if (amount != 0) pool.withdraw(asset,uint128(amount),false);
        if (fee != 0) pool.withdraw(asset,uint128(fee),true);
        require(token.balanceOf(address(this)) == self + amount + fee, "debit mismatch");
        token.safeTransfer(msg.sender,amount + fee);
        require(token.balanceOf(msg.sender) == owner + amount + fee
            && token.balanceOf(address(this)) == self, "recipient mismatch");
    }

    /// An exit never depends on an off-chain price or on a treasury signature.
    /// The mandate is observational. It cannot borrow LP assets, open orders,
    /// earmark collateral or assign external P&L to participants.
    function exit(uint256 shares,uint256 min0,uint256 min1,uint256 version,uint256 deadline)
        external nonReentrant
    {
        _window(version,deadline);
        Account storage p = accounts[msg.sender];
        require(block.timestamp >= p.unlockedAt, "holding period");
        (uint256 a,uint256 b,uint256 fee) = previewExit(msg.sender,shares);
        require((a > 0 || b > 0 || (shares == p.units && fee > 0)) && a >= min0 && b >= min1, "minimum assets");
        _update(p);
        require(p.credit == fee && fee <= MAX, "fee");
        p.credit = 0;
        p.claimed += fee;
        paidFees += fee;
        p.units -= shares;
        supply -= shares;
        p.out0 += a;
        p.out1 += b;
        if (p.units == 0) {
            providers--;
            p.unlockedAt = 0;
            // Forgo any sub-micro remainder on full exit. Never credit it
            // to a different cohort, including a later fresh position.
            p.remainder = 0;
        }
        // V5 withdraw is whenNotPaused. No transaction can interleave these
        // steps. The revision guard also reverts reentrant market activity.
        bool stopped = pool.paused();
        if (stopped) pool.resume();
        _pay(base,a,0);
        _pay(usd,b,fee);
        if (stopped) pool.pause();
        uint256 updates = (a > 0 ? 1 : 0) + uint256(b > 0 ? 1 : 0) + uint256(fee > 0 ? 1 : 0);
        require(pool.revision() == version + updates + (stopped ? 2 : 0)
            && pool.paused() == stopped && _free(), "changed during exit");
        emit Exited(msg.sender,shares,a,b,fee);
    }
}
