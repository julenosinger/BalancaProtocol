// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {DynamicMarket} from "./DynamicMarket.sol";
import {Inventory} from "./Inventory.sol";

// Elysium 99901 only. Never silently replace native reads with signatures.
interface Pin {
    function status() external view returns(uint8,uint8,uint64,uint64,uint64,uint64,uint64,uint64);
    function requireLive(uint64 maxAge) external view returns(uint64,uint64);
    function readCost(address at,uint64 length,uint64 output) external view returns(uint64,uint64);
}

contract ElysiumGate {
    struct PerpAsset { string coin; uint32 marginTableId; uint8 szDecimals; uint8 maxLeverage; bool onlyIsolated; }
    Pin constant CORE=Pin(address(0xe15));
    uint32 constant HYPE=159;
    uint64 public immutable epoch;
    uint16 public immutable minimumMarginBps;
    address public immutable account;

    constructor(uint64 epoch_,uint16 margin_,address account_) {
        require(block.chainid==99901&&margin_>0&&margin_<=10000&&account_!=address(0),"mandate");
        epoch=epoch_;
        minimumMarginBps=margin_;
        account=account_;
        _live();
    }

    function _live() internal view returns(uint64 height) {
        (uint8 state,uint8 reason,,uint64 h,uint64 ms,,uint64 age,uint64 e)=CORE.status();
        require(state==0&&reason==0&&h>0&&ms>0&&age<=2000&&e==epoch,"native pin");
        (uint64 checked,uint64 observed)=CORE.requireLive(2000);
        require(checked==h&&observed==ms,"pin changed");
        return h;
    }

    function _read(address at,bytes memory arg,uint64 length) private view returns(bytes memory data) {
        (uint64 cost,)=CORE.readCost(at,uint64(arg.length),length);
        require(cost!=0&&gasleft()>5000+uint256(cost)*64/63,"native gas");
        (bool ok,bytes memory result)=at.staticcall{gas:cost}(arg);
        require(ok&&result.length==length,"native unavailable");
        return result;
    }

    function validate(Inventory.Frame calldata f) external view {
        uint64 height=_live();
        require(f.marginBps>=minimumMarginBps&&f.sourceChain==999&&f.asset==HYPE,"mandate");
        bytes memory index=abi.encode(HYPE);
        // 0x80A is a fast read. Requiring the heavy 0x8F1 in every join
        // would prevent delegated accounts from supplying liquidity.
        bytes memory raw=_read(address(0x80a),index,256);
        PerpAsset memory meta=abi.decode(raw,(PerpAsset));
        require(keccak256(raw)==keccak256(abi.encode(meta))&&keccak256(bytes(meta.coin))==keccak256("HYPE")&&
            meta.szDecimals<=6&&uint256(meta.maxLeverage)*f.marginBps>=10000,"native asset");
        require(f.bidDepth>0&&f.askDepth>0,"signed depth");
        uint256 factor=10**uint256(meta.szDecimals);
        uint256 oracle=uint256(abi.decode(_read(address(0x807),index,32),(uint64)))*factor;
        require(oracle!=0&&oracle==f.oracle,"native mark");
        (uint64 bid,uint64 ask)=abi.decode(_read(address(0x80e),index,64),(uint64,uint64));
        require(bid!=0&&bid<=ask&&uint256(bid)*factor==f.bestBid&&uint256(ask)*factor==f.bestAsk,"native spread");
        (int64 lots,,,,)=abi.decode(_read(address(0x813),abi.encode(account,HYPE),160),
            (int64,uint64,int64,uint32,bool));
        require(int256(lots)*int256(1e18/factor)==f.readPosition,"native position");
        require(_live()==height,"snapshot moved");
    }
}

contract MainnetPropAMM is DynamicMarket {
    ElysiumGate public immutable gate;
    constructor(address[8] memory roles,address[] memory excluded,uint64 epoch,uint16 minimumMarginBps)
        DynamicMarket(roles,excluded)
    {
        require(block.chainid==99901,"Mainnet only");
        gate=new ElysiumGate(epoch,minimumMarginBps,roles[3]);
    }

    function _native(Inventory.Frame calldata f) internal view override {
        gate.validate(f);
    }
}
