// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {PositionCore, IReserve} from "./generated/PositionCore.sol";

/// Isolated V5. The AMM authenticates both observations before this single call.
/// The underlying position, margin, fill, order and risk accounting is V4.
contract AtomicMandate is PositionCore {
    constructor(IReserve v, address dedicated, address observer) PositionCore(v, dedicated, observer) {}

    function recordPair(Observation calldata a, Observation calldata b) external {
        require(msg.sender == address(vault) && !vault.paused(), "vault only");
        require(first.evidence == 0 && pending == 0, "pending");
        _witness(a);
        _reconcile(a.evidence, b);
    }
}
