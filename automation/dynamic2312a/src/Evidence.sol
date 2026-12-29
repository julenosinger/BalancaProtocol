// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Inventory} from "./Inventory.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";

interface ArbAnchor {
    function arbChainID() external view returns(uint256);
    function arbBlockNumber() external view returns(uint256);
    function arbBlockHash(uint256) external view returns(bytes32);
}

abstract contract Evidence is EIP712 {
    bytes32 public immutable market;
    address public immutable hedge;
    address public immutable guardian;
    address[4] public observers; // witness, reconciler, reporter, verifier
    uint256 public revision;
    bool public paused;
    uint64 public lastSource;
    bytes32 constant TYPEHASH=keccak256("Attestation(bytes32 market,uint8 role,bytes32 frame,bytes32 previous)");
    event Halt(bool paused,uint256 revision);

    constructor(address[8] memory roles,address[] memory excluded) EIP712("PROMMX Dynamic","2.3.12A") {
        for(uint256 i;i<8;++i) {
            require(roles[i]!=address(0)&&roles[i]!=address(this),"role");
            for(uint256 j;j<i;++j) require(roles[i]!=roles[j],"overlap");
        }
        require(excluded.length!=0,"segregation");
        for(uint256 i;i<excluded.length;++i) require(excluded[i]!=address(0)&&excluded[i]!=roles[3],"hedge reuse");
        guardian=roles[2];
        hedge=roles[3];
        for(uint256 i;i<4;++i) observers[i]=roles[4+i];
        market=keccak256(abi.encode(block.chainid,address(this),roles,excluded));
    }

    function halt(bool value) external {
        require(msg.sender==guardian&&paused!=value,"guardian");
        paused=value;
        emit Halt(value,++revision);
    }

    function digest(uint8 role,bytes32 frame,bytes32 previous) public view returns(bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(TYPEHASH,market,role,frame,previous)));
    }

    // Independent observers must validate the raw data before attesting this exact snapshot.
    // No proof is authorization to spend funds.
    function _verify(Inventory.Frame calldata f,bytes[4] calldata signatures,bytes32 action)
        internal view returns(bytes32 frame)
    {
        require(!paused&&f.revision==revision&&action==f.action,"changed");
        require(f.observed<=block.timestamp&&f.validUntil>=block.timestamp&&
            f.validUntil<=f.observed+15,"stale");
        require((block.chainid==99801&&f.sourceChain==998&&f.asset==135)||
            (block.chainid==99901&&f.sourceChain==999&&f.asset==159),"source");
        require(f.first>lastSource&&f.second>f.first&&f.infoBlock!=0&&
            f.readBlock!=0&&f.readBlock!=f.infoBlock&&f.book!=0&&f.candles!=0,"evidence");
        ArbAnchor arb=ArbAnchor(address(100));
        uint256 h=arb.arbBlockNumber();
        require(arb.arbChainID()==block.chainid&&h>f.height&&h-f.height<=256&&
                f.anchor!=0&&arb.arbBlockHash(f.height)==f.anchor,"fork");
        require(f.bid!=0&&f.bid<=f.ask&&f.oracle!=0&&
                uint256(f.bid)*10000>=uint256(f.oracle)*9950&&
                uint256(f.ask)*10000<=uint256(f.oracle)*10050,"price");
        require(f.marginBps!=0&&f.marginBps<=10000&&f.openOrders==0&&
                f.infoPosition==f.readPosition,"hedge");
        frame=keccak256(abi.encode(f));
        bytes32 prev;
        for(uint8 i;i<4;++i) {
            bytes32 d=digest(i,frame,prev);
            require(ECDSA.recover(d,signatures[i])==observers[i],"proof");
            prev=d;
        }
    }
}
