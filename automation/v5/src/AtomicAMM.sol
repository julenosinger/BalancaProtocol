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
        bytes32 scope = _position(o, p, sig[0], sig[1]);
        bytes32 payload = proofs.verifyPrices(scope, m, sig[2], sig[3]);
        require(!usedBook[m.book] && m.sourceBlock == p.nextBlock && m.time == p.read.observedAt, "price anchor");
        usedBook[m.book] = true;
        _attest(m.price, m.time);
        _observe(m.feed);
        // All four updates and the original V4 quote, risk checks and both transfers roll back together.
        id = _settle(o.buy, o.size, o.maxIn, o.minOut, o.deadline, o.version + 4, o.nonce);
        emit AtomicTrade(scope, id, payload);
    }
}
