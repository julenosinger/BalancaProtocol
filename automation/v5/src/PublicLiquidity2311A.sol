// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {PublicLiquidity2311} from "./PublicLiquidity2311.sol";
import {AtomicAMM} from "./AtomicAMM.sol";
import {AtomicProofs as P} from "./AtomicProofs.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";

/// This contract never receives a treasury role. Neither it nor the recovery
/// address of the AMM can propose a transfer of the controller's authority.
contract OpeningReview2311A is EIP712 {
    PublicLiquidity2311A public immutable controller;
    uint256 public nonce;
    bytes32 public constant TYPEHASH = keccak256(
        "Replace(address controller,address market,uint256 epoch,uint256 nonce,uint8 slot,address prior,address next,uint64 deadline)"
    );

    struct Request {
        uint8 slot;
        address next;
        uint64 ready;
        uint256 epoch;
    }
    Request public pending;

    event Scheduled(uint256 indexed id, uint8 slot, address indexed prior, address indexed next, uint64 ready);
    event Cancelled(uint256 indexed id);
    event Applied(uint256 indexed id);

    constructor() EIP712("PROMMX Public Liquidity Recovery", "1") {
        controller = PublicLiquidity2311A(msg.sender);
    }

    function _close(uint256 a, uint256 b) private pure returns (bool) {
        return (a > b ? a - b : b - a) * 100 <= b;
    }

    // Non-trading order signed for the controller alone. The position proof
    // is consumed by the controller's subsequent reconcileAtomic in the same tx.
    function verify(P.Order calldata o, P.Pair calldata p, P.Prices calldata m, bytes[4] calldata sig)
        external view returns (uint256 until)
    {
        AtomicAMM v = controller.pool();
        require(o.trader == address(controller) && !o.buy && o.size == 0 && o.maxIn == 0 && o.minOut == 0, "scope");
        bytes32 scope = v.proofs().verifyPosition(o,p,sig[0],sig[1]);
        v.proofs().verifyPrices(scope,m,sig[2],sig[3]);
        require(p.info.size == 0 && p.read.size == 0 && p.info.freeMargin >= 10e6 && p.read.freeMargin >= 10e6,
                "observation");
        require(m.time == p.read.observedAt && m.sourceBlock == p.nextBlock && !v.usedBook(m.book), "anchor");
        require(m.feed.time >= p.info.observedAt && m.feed.time <= block.timestamp
            && m.feed.depth >= v.maxSize(), "market");
        uint256 carry = uint256(m.feed.funding < 0 ? -int256(m.feed.funding) : int256(m.feed.funding));
        require((uint256(m.feed.spread) + 1) / 2 + m.feed.volatility + m.feed.slippage + carry + 34 <= 500, "edge");
        require(m.price != 0 && m.price <= controller.priceCeiling()
            && _close(m.feed.oracle,m.price) && _close(m.feed.mark,m.feed.oracle)
            && _close(m.feed.mark,m.price), "opening price");
        until = uint256(p.info.observedAt) + 15;
        if (o.deadline < until) until = o.deadline;
        require(block.timestamp < until, "expired");
    }

    function members() public view returns (address[4] memory) {
        return [controller.witness(),controller.reconciler(),controller.reporter(),controller.verifier()];
    }

    function digest(uint8 slot, address next, uint64 deadline) public view returns (bytes32) {
        AtomicAMM v = controller.pool();
        return _hashTypedDataV4(keccak256(abi.encode(TYPEHASH,address(controller),address(v),v.roleEpoch(),
            nonce,slot,members()[slot],next,deadline)));
    }

    // The guardian cannot appoint a replacement alone. The affected key is
    // excluded from both endorsements, including when that key is compromised.
    function schedule(uint8 slot, address next, uint64 deadline, bytes[2] calldata endorsements) external {
        AtomicAMM v = controller.pool();
        require(msg.sender == controller.guardian() && v.paused() && slot < 4 && pending.ready == 0, "guardian");
        require(block.timestamp <= deadline && deadline <= block.timestamp + 1 days, "deadline");
        require(uint160(next) > 65535 && next != address(this) && next != address(controller)
            && next != address(v) && next != address(v.proofs()) && next != address(controller.mandate())
            && next != controller.independentAccount() && next != v.recoveryAdmin()
            && next != v.guardian() && next != v.base() && next != v.usd(), "reserved");
        address[4] memory ids = members();
        bytes32 d = digest(slot,next,deadline);
        address a = ECDSA.recover(d,endorsements[0]);
        address b = ECDSA.recover(d,endorsements[1]);
        require(a != b, "duplicate");
        uint256 votes;
        for (uint256 i; i < 4; ++i) {
            require(next != ids[i], "overlap");
            if (slot != i && (ids[i] == a || ids[i] == b)) votes++;
        }
        require(votes == 2, "quorum");
        pending = Request(slot,next,uint64(block.timestamp + 48 hours),v.roleEpoch());
        emit Scheduled(nonce++,slot,ids[slot],next,pending.ready);
    }

    function cancel() external {
        require(pending.ready != 0 && (msg.sender == controller.guardian()
            || block.timestamp > uint256(pending.ready) + 7 days), "pending");
        delete pending;
        emit Cancelled(nonce - 1);
    }

    function applyReplacement() external {
        Request memory r = pending;
        AtomicAMM v = controller.pool();
        require(r.ready != 0 && block.timestamp >= r.ready && block.timestamp <= uint256(r.ready) + 7 days
            && v.paused() && v.roleEpoch() == r.epoch, "timelock");
        delete pending;
        controller.replaceSigner(r.slot,r.next);
        emit Applied(nonce - 1);
    }
}

/// New, independent market only. Shares, realized-fee indexing, atomic transfers
/// and self-service exits (including while paused) are inherited unchanged.
contract PublicLiquidity2311A is PublicLiquidity2311 {
    OpeningReview2311A public immutable review;
    uint256 public openingRevision;
    uint256 public validThrough;
    uint128 private opening;
    mapping(bytes32 => bool) public opened;

    event Primed(uint256 indexed version, bytes32 indexed book, uint128 price, uint256 validThrough);

    constructor(address a,address b,address stop,address w,address r,address feed,address check,
                address externalAccount,uint128 ceiling)
        PublicLiquidity2311(a,b,stop,w,r,feed,check,externalAccount,ceiling)
    {
        // Only a cap at bootstrap, never a price or a guarantee of external backing.
        require(ceiling <= 200e6, "nominal cap");
        review = new OpeningReview2311A();
        address x = address(review);
        require(x != stop && x != w && x != r && x != feed && x != check && x != externalAccount, "review role");
    }

    // Fee accounting at the pre-mint index excludes historical revenue.
    // Admission still checks market risk. Redemption never consults live proofs.
    function HOLD() public pure override returns (uint256) { return 0; }

    function _limits(AtomicAMM v) internal override {
        // No offset credit for an external short can lift the inventory cap.
        v.setLimits(0, 5e16, 5e16, 4e16, 2e16);
    }

    function priceCeiling() external view returns (uint128) { return initialReference; }

    function bootstrapPrice() public view override returns (uint128) {
        if (opening == 0 || supply != 0 || block.timestamp > validThrough || pool.revision() != openingRevision)
            return 0;
        return opening;
    }

    function prime(P.Order calldata o,P.Pair calldata p,P.Prices calldata m,bytes[4] calldata sig)
        external nonReentrant
    {
        require(supply == 0 && bootstrapPrice() == 0 && !opened[m.book], "not empty or already priced");
        uint256 until = review.verify(o,p,m,sig);
        pool.reconcileAtomic(o,p,sig[0],sig[1]);
        opened[m.book] = true;
        openingRevision = pool.revision();
        validThrough = until;
        opening = m.price;
        emit Primed(openingRevision,m.book,opening,until);
    }

    function replaceSigner(uint8 slot,address next) external nonReentrant {
        require(msg.sender == address(review) && pool.paused() && next != setup && slot < 4, "review");
        if (slot == 0) witness = next;
        else if (slot == 1) reconciler = next;
        else if (slot == 2) reporter = next;
        else verifier = next;
        // Always invalidate *both* sources, every open price and observation.
        // Remain paused. The guardian must resume separately.
        pool.setSources(reporter,verifier);
        mandate.rotateObserver(reconciler,witness);
        mandate.configure(address(0),0,0);
        delete opening;
    }
}
