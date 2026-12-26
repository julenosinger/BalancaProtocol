// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

// Anvil-only ArbSys surface. The anchors are hashes of real local parents.
contract LocalArb239 {
    function arbBlockHash(uint256 height) external view returns(bytes32) { return blockhash(height); }
    function arbBlockNumber() external view returns(uint256) { return block.number; }
    function arbChainID() external view returns(uint256) { return block.chainid; }
}
