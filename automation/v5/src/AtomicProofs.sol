// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AtomicCore} from "./generated/AtomicCore.sol";
import {PositionCore} from "./generated/PositionCore.sol";
import {AtomicMandate} from "./AtomicMandate.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";

interface IArbSys {
    function arbChainID() external view returns (uint256);
    function arbBlockNumber() external view returns (uint256);
    function arbBlockHash(uint256 height) external view returns (bytes32);
}

/// Experimental Elysium deployment only. No executor, admin or signature accepted by V4.
contract AtomicProofs is EIP712 {
    AtomicCore public immutable vault;
    IArbSys private constant ARB = IArbSys(address(100));
    bytes32 private constant TYPEHASH =
        keccak256("Evidence(bytes32 role,bytes32 scope,bytes32 payload,bytes32 predecessor)");

    struct Order {
        address trader;
        bool buy;
        uint128 size;
        uint128 maxIn;
        uint128 minOut;
        uint64 deadline;
        uint256 nonce;
        uint256 version;
        uint256 sequence;
        uint64 height;
        bytes32 anchor;
    }

    struct Pair {
        PositionCore.Observation info;
        PositionCore.Observation read;
        uint64 firstHeight; // external HyperEVM anchor taken with Info
        uint64 nextHeight;
        bytes32 firstBlock;
        bytes32 nextBlock;
        uint32 sourceChain;
        uint16 asset;
    }

    struct Prices {
        AtomicCore.Market feed;
        uint128 price;
        uint64 time;
        bytes32 book;
        bytes32 sourceBlock;
    }

    constructor() EIP712("Balanca.Atomic", "5") {
        vault = AtomicCore(msg.sender);
    }

    function _context(Order calldata o) private view returns (bytes32) {
        AtomicMandate h = AtomicMandate(address(vault.hedgeMandate()));
        require(address(h.vault()) == address(vault) && h.active() == 0 && h.pending() == 0, "mandate");
        require(
            o.version == vault.revision() && o.sequence == h.sequence() + 1 && o.nonce == vault.nonces(o.trader),
            "version"
        );
        require(o.deadline >= block.timestamp && o.deadline <= block.timestamp + 30, "deadline");
        uint256 height = ARB.arbBlockNumber();
        require(
            ARB.arbChainID() == block.chainid && height > o.height && height - o.height <= 256 && o.anchor != 0
                && ARB.arbBlockHash(o.height) == o.anchor,
            "fork"
        );
        address[9] memory people = [
            vault.treasury(),
            vault.guardian(),
            vault.recoveryAdmin(),
            vault.reporter(),
            vault.verifier(),
            h.witness(),
            h.reconciler(),
            h.account(),
            h.operator()
        ];
        for (uint256 i; i < people.length; ++i) {
            if (i == 8 && people[i] == address(0)) continue;
            require(
                people[i] != address(0) && people[i] != address(this) && people[i] != address(h) && people[i] != address(vault)
                    && people[i] != vault.base() && people[i] != vault.usd(),
                "role"
            );
            for (uint256 j; j < i; ++j) {
                require(people[i] != people[j], "role overlap");
            }
        }
        require(h.riskConfigured() && h.epoch() == vault.roleEpoch(), "epoch");
        return keccak256(
            abi.encode(
                o,
                address(h),
                h.marketId(),
                vault.roleEpoch(),
                h.epoch(),
                people,
                h.expiry(),
                h.maxOrder(),
                h.lastObservation()
            )
        );
    }

    function _digest(bytes32 role, bytes32 scope, bytes32 payload, bytes32 prior) private view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(TYPEHASH, role, scope, payload, prior)));
    }

    // Deliberately return typed inputs as well as the context. A signer can recompute every digest.
    function positionScope(Order calldata o, Pair calldata p)
        public
        view
        returns (bytes32 context, bytes32 witnessPayload, bytes32 reconcilerPayload)
    {
        context = _context(o);
        if (o.buy && o.size == 0) context = keccak256(abi.encode(keccak256("Balanca.PausedPilot.v1"), context));
        require(
            (block.chainid == 99801 && p.sourceChain == 998 && p.asset == 135)
                || (block.chainid == 99901 && p.sourceChain == 999 && p.asset == 159),
            "HYPE market"
        );
        witnessPayload = keccak256(abi.encode(p.info, p.firstHeight, p.firstBlock, p.sourceChain, p.asset));
        reconcilerPayload = keccak256(abi.encode(p.read, p.nextHeight, p.nextBlock, p.sourceChain, p.asset));
    }

    function verifyPosition(Order calldata o, Pair calldata p, bytes calldata w, bytes calldata r)
        external
        view
        returns (bytes32 bundle)
    {
        require(
            p.firstHeight > 0 && p.nextHeight > p.firstHeight && p.firstBlock != 0 && p.nextBlock != 0
                && p.nextBlock != p.firstBlock,
            "source order"
        );
        (bytes32 c, bytes32 x, bytes32 y) = positionScope(o, p);
        bytes32 a = _digest(keccak256("Witness.Info"), c, x, 0);
        bytes32 b = _digest(keccak256("Reconciler.L1Read"), c, y, a);
        AtomicMandate h = AtomicMandate(address(vault.hedgeMandate()));
        require(ECDSA.recover(a, w) == h.witness() && ECDSA.recover(b, r) == h.reconciler(), "position signature");
        return keccak256(abi.encode(c, a, b));
    }

    function verifyPrices(bytes32 scope, Prices calldata m, bytes calldata report, bytes calldata attest)
        external
        view
        returns (bytes32 payload)
    {
        require(m.book != 0 && m.sourceBlock != 0 && m.book != m.sourceBlock, "sources");
        payload = keccak256(abi.encode(m));
        require(
            ECDSA.recover(_digest(keccak256("Reporter.Info"), scope, payload, 0), report) == vault.reporter()
                && ECDSA.recover(_digest(keccak256("Verifier.L1Read"), scope, payload, 0), attest) == vault.verifier(),
            "price signature"
        );
    }
}
