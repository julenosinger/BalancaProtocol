// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {PositionCore, IReserve} from "./generated/PositionCore.sol";

/// Isolated V5. The AMM authenticates both observations before this single call.
/// The underlying position, margin, fill, order and risk accounting is V4.
contract AtomicMandate is PositionCore {
    constructor(IReserve v, address dedicated, address observer) PositionCore(v, dedicated, observer) {}

    // No order, credit, evidence consumption or change to reconciliation state.
    function checkPilot(Observation calldata a, Observation calldata b) external view {
        require(vault.paused() && operator == address(0) && first.evidence == 0 && position == 0, "pilot state");
        _validate(a);
        _validate(b);
        require(a.size == 0 && b.size == 0 && a.evidence != b.evidence && b.observedAt > a.observedAt, "pilot pair");
        require(block.timestamp <= uint256(a.observedAt) + 15, "pilot expired");
    }

    function recordPair(Observation calldata a, Observation calldata b) external {
        require(msg.sender == address(vault) && !vault.paused(), "vault only");
        require(first.evidence == 0 && pending == 0, "pending");
        _witness(a);
        _reconcile(a.evidence, b);
    }
}
