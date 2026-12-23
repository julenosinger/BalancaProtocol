// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AtomicCore} from "./generated/AtomicCore.sol";
import {AtomicMandate} from "./AtomicMandate.sol";
import {AtomicProofs, IArbSys} from "./AtomicProofs.sol";

contract AtomicAMM is AtomicCore {
    AtomicProofs public immutable proofs;
    uint64 public lastHyperHeight;
    mapping(bytes32 => bool) public usedBook;
    event Checkpoint(bytes32 indexed scope, uint256 sequence, bytes32 info, bytes32 read);
    event AtomicTrade(bytes32 indexed scope, bytes32 indexed id, bytes32 prices);

    constructor(
        address a,
        address b,
        address owner,
        address stop,
        address feed,
        address independent,
        uint128 goal,
        uint128 bound
    ) AtomicCore(a, b, owner, stop, feed, independent, goal, bound) {
        require(unit == 1e18 && IArbSys(address(100)).arbChainID() == block.chainid, "Elysium");
        proofs = new AtomicProofs();
    }

    bytes32 public pilotDigest;
    event PilotVerified(bytes32 indexed digest, bytes32 indexed scope, bytes32 prices, uint256 revision);

    function _unpause() internal override {
        AtomicMandate h = AtomicMandate(address(hedgeMandate));
        require(address(h) != address(0) && h.riskConfigured() && h.sequence() > 0 && h.epoch() != 0, "setup");
        super._unpause();
    }

    function _empty(address token, bool isolate) private view {
        (uint256 actual, uint256 tracked) = reconcile(token);
        // Only Treasury deposits create inventory. Unsolicited tokens have no
        // claims, no price impact and cannot be swept by this function.
        require(tracked == 0 && (isolate || actual == 0), "pilot capital");
    }

    // Separate one-shot receipt for a paused deployment. It cannot write an oracle,
    // credit margin, authorize a hedge, increment the trade nonce or transfer tokens.
    function recordPilot(
        AtomicProofs.Order calldata o,
        AtomicProofs.Pair calldata p,
        AtomicProofs.Prices calldata m,
        bytes[4] calldata sig
    ) external onlyTreasury whenPaused nonReentrant returns (bytes32 digest) {
        return _pilot(o, p, m, sig, false);
    }

    // Explicit Treasury opt-in to tolerate unaccounted ERC-20 surplus.
    // Both selectors share the same one-shot digest, domain and risk checks.
    function recordIsolatedPilot(
        AtomicProofs.Order calldata o,
        AtomicProofs.Pair calldata p,
        AtomicProofs.Prices calldata m,
        bytes[4] calldata sig
    ) external onlyTreasury whenPaused nonReentrant returns (bytes32) {
        return _pilot(o, p, m, sig, true);
    }

    function _pilot(
        AtomicProofs.Order calldata o,
        AtomicProofs.Pair calldata p,
        AtomicProofs.Prices calldata m,
        bytes[4] calldata sig,
        bool isolate
    ) private returns (bytes32 digest) {
        require(pilotDigest == 0 && proposedTreasury == address(0), "pilot closed");
        require(o.trader == msg.sender && o.buy && o.size == 0 && o.maxIn == 0 && o.minOut == 0, "pilot only");
        _empty(base, isolate);
        _empty(usd, isolate);
        AtomicMandate(address(hedgeMandate)).checkPilot(p.info, p.read);
        bytes32 scope = proofs.verifyPosition(o, p, sig[0], sig[1]);
        bytes32 prices = proofs.verifyPrices(scope, m, sig[2], sig[3]);
        require(m.sourceBlock == p.nextBlock && m.time == p.read.observedAt && p.firstHeight >= lastHyperHeight, "price anchor");
        Market calldata f = m.feed;
        require(f.time <= block.timestamp && uint256(f.time) + 15 >= block.timestamp && f.depth >= maxSize, "pilot market");
        require(m.price > 0 && _within(f.oracle, m.price) && _within(f.mark, f.oracle), "divergence");
        uint256 carry = uint256(f.funding < 0 ? -int256(f.funding) : int256(f.funding));
        require((uint256(f.spread)+1)/2 + f.volatility + f.slippage + carry + 34 <= 500, "risk");
        digest = keccak256(abi.encode(scope, prices));
        pilotDigest = digest;
        emit PilotVerified(digest, scope, prices, revision);
    }

    function _within(uint256 a, uint256 b) private pure returns (bool) {
        return (a > b ? a-b : b-a) * 100 <= b;
    }

    function _position(AtomicProofs.Order calldata o, AtomicProofs.Pair calldata p, bytes calldata w, bytes calldata r)
        private
        returns (bytes32 bundle)
    {
        require(msg.sender == o.trader, "trader");
        bundle = proofs.verifyPosition(o, p, w, r);
        require(p.firstHeight >= lastHyperHeight, "old anchor");
        AtomicMandate h = AtomicMandate(address(hedgeMandate));
        // V4 revalidates times, previous epoch, account, market, unused evidence, sequence,
        // equality of positions and the conservative minimum of the two margin readings.
        h.recordPair(p.info, p.read);
        lastHyperHeight = p.nextHeight;
        require(h.sequence() == o.sequence && revision == o.version + 2, "sequence");
        emit Checkpoint(bundle, o.sequence, p.info.evidence, p.read.evidence);
    }

    function reconcileAtomic(
        AtomicProofs.Order calldata o,
        AtomicProofs.Pair calldata p,
        bytes calldata w,
        bytes calldata r
    ) external nonReentrant whenNotPaused {
        require(o.size == 0 && o.maxIn == 0 && o.minOut == 0 && !o.buy, "reconcile only");
        _position(o, p, w, r);
        nonces[msg.sender]++;
    }

    function swapAtomic(
        AtomicProofs.Order calldata o,
        AtomicProofs.Pair calldata p,
        AtomicProofs.Prices calldata m,
        bytes[4] calldata sig
    ) external nonReentrant whenNotPaused returns (bytes32 id) {
        require(o.size > 0, "size");
        bytes32 scope = _position(o, p, sig[0], sig[1]);
        bytes32 payload = proofs.verifyPrices(scope, m, sig[2], sig[3]);
        require(!usedBook[m.book] && m.sourceBlock == p.nextBlock && m.time == p.read.observedAt, "price anchor");
        usedBook[m.book] = true;
        _attest(m.price, m.time);
        _observe(m.feed);
        // All four updates and the original V4 quote, risk checks and both transfers roll back together.
        id = _settle(o.buy, o.size, o.maxIn, o.minOut, o.deadline, o.version + 4, o.nonce);
        // Include the external leg in the gross limit. Permit reducing an existing breach.
        int256 externalSize = int256(p.read.size);
        uint256 gross = economicExposure() + uint256(externalSize < 0 ? -externalSize : externalSize);
        require(o.buy || gross <= maxGrossExposure, "gross");
        emit AtomicTrade(scope, id, payload);
    }
}
