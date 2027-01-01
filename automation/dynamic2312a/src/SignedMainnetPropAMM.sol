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

    address public immutable settlementExecutor;
    bool public tradingEnabled;
    error PolicyAge();
    error SourceCollision();
    error UnverifiedDepth();
    error PolicyBounds();
    error Closed();
    error Segregation();
    event TradingEnabled(uint256 revision);

    constructor(address[8] memory roles,address[] memory excluded,bytes32 policy,
        uint16 marginBps,uint16 costBps,uint16 lifetime,address executor_) DynamicMarket(roles,excluded) {
        require(block.chainid==99901,"Mainnet only");
        require(policy!=0&&marginBps>0&&marginBps<=10000&&costBps<40&&lifetime>0&&lifetime<=15,"mandate");
        if(executor_==address(0)||executor_==address(this)) revert Segregation();
        for(uint256 i;i<roles.length;i++) if(roles[i]==executor_) revert Segregation();
        for(uint256 i;i<excluded.length;i++) if(excluded[i]==executor_) revert Segregation();
        settlementExecutor=executor_;
        mandate=policy;
        minimumMarginBps=marginBps;
        minimumCostBps=costBps;
        maxAge=lifetime;
        // No admission window before the guardian's first explicit release.
        // halt(false) advances revision, invalidating all pre-release frames.
        paused=true;
        emit Halt(true,revision);
    }

    // Release of LP admission does not release trading. Every halt and
    // every final burn retires the previous authorization, even after reseeding.
    function halt(bool value) public override {
        super.halt(value);
        tradingEnabled=false;
    }

    function enableTrading(uint256 expectedRevision) external {
        if(msg.sender!=guardian||paused||tradingEnabled||revision!=expectedRevision||totalSupply()==0) revert Closed();
        tradingEnabled=true;
        emit TradingEnabled(++revision);
    }

    function _admit(Order calldata o) internal view override {
        if(!tradingEnabled) revert Closed();
        if(o.executor!=settlementExecutor||o.owner==hedge||o.owner==settlementExecutor) revert Segregation();
    }

    function _update(address from,address to,uint256 amount) internal override {
        if(to==hedge||to==settlementExecutor) revert Segregation();
        super._update(from,to,amount);
        if(to==address(0)&&totalSupply()==0) tradingEnabled=false;
    }

    function digest(uint8 role,bytes32 frame,bytes32 previous) public view override returns(bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(SIGNED,MODE,mandate,hedge,market,role,frame,previous)));
    }

    // The hook runs only after verification of all four ordered attestations,
    // the action, revision, observation times and canonical ArbSys anchor.
    function _native(Inventory.Frame calldata f) internal view override {
        require(f.sourceChain==999&&f.asset==159&&f.observed>0&&f.validUntil<=f.observed+maxAge,PolicyAge());
        require(f.marginBps>=minimumMarginBps&&f.costBps>=minimumCostBps,PolicyBounds());
        require(f.freeInfo!=0&&f.freeRead!=0&&f.hedgeDepth!=0&&f.bidDepth!=0&&f.askDepth!=0,UnverifiedDepth());
        // LPs may redeem the full spot reserve at any time. Check the
        // zero-spot endpoint too, independent of the current offset.
        int256 position=int256(f.infoPosition);
        require(uint256(position<0?-position:position)<=Inventory.coverage(f),"exit coverage");
        require(f.infoBlock!=f.anchor&&f.readBlock!=f.anchor,SourceCollision());
    }
}
