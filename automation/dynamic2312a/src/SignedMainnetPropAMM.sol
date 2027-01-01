// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {DynamicMarket} from "./DynamicMarket.sol";
import {Inventory} from "./Inventory.sol";

// Separately deployed market. No runtime fallback, switch, native-read claim
// or borrowing from another pool. Off-chain witnesses remain trust assumptions.
contract SignedMainnetPropAMM is DynamicMarket {
    bytes32 public constant MODE = keccak256("PROMMX_2312A_INDEPENDENT_OBSERVATIONS");
    bytes32 private constant SIGNED = keccak256(
        "IndependentObservation(bytes32 mode,bytes32 mandate,address hedge,bytes32 market,uint8 role,bytes32 frame,bytes32 previous)"
    );
    bytes32 public immutable mandate;
    uint16 public immutable minimumMarginBps;
    uint16 public immutable minimumCostBps;
    uint16 public immutable maxAge;

    constructor(address[8] memory roles,address[] memory excluded,bytes32 policy,
        uint16 marginBps,uint16 costBps,uint16 lifetime) DynamicMarket(roles,excluded) {
        require(block.chainid==99901,"Mainnet only");
        require(policy!=0&&marginBps>0&&marginBps<=10000&&costBps<40&&lifetime>0&&lifetime<=15,"mandate");
        mandate=policy;
        minimumMarginBps=marginBps;
        minimumCostBps=costBps;
        maxAge=lifetime;
        // No admission window before the guardian's first explicit release.
        // halt(false) advances revision, invalidating all pre-release frames.
        paused=true;
        emit Halt(true,revision);
    }

    function digest(uint8 role,bytes32 frame,bytes32 previous) public view override returns(bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(SIGNED,MODE,mandate,hedge,market,role,frame,previous)));
    }

    // The hook runs only after verification of all four ordered attestations,
    // the action, revision, observation times and canonical ArbSys anchor.
    function _native(Inventory.Frame calldata f) internal view override {
        require(f.sourceChain==999&&f.asset==159&&f.observed>0&&f.validUntil<=f.observed+maxAge,"policy age");
        require(f.marginBps>=minimumMarginBps&&f.costBps>=minimumCostBps,"policy bounds");
        require(f.freeInfo!=0&&f.freeRead!=0&&f.hedgeDepth!=0&&f.bidDepth!=0&&f.askDepth!=0,"unverified depth");
        // LPs may redeem the full spot reserve at any time. Check the
        // zero-spot endpoint too, independent of the current offset.
        int256 position=int256(f.infoPosition);
        require(uint256(position<0?-position:position)<=Inventory.coverage(f),"exit coverage");
        require(f.infoBlock!=f.anchor&&f.readBlock!=f.anchor,"separate source");
    }
}
