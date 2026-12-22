// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";

interface IMarketScope {
    function revision() external view returns (uint256);
    function roleEpoch() external view returns (uint256);
    function reporter() external view returns (address);
    function verifier() external view returns (address);
    function hedgeMandate() external view returns (address);
    function paused() external view returns (bool);
}

// Lab only. This shadow register cannot update V4, reset AMM depth or custody tokens.
contract AtomicMarket is EIP712 {
    struct Feed {
        uint128 oracle; uint128 mark; uint128 depth; uint64 time;
        uint16 spread; uint16 volatility; uint16 slippage; int16 funding;
    }
    struct Reference { uint128 price; uint64 time; bytes32 sourceBlock; }
    bytes32 private constant TYPEHASH=keccak256("Evidence(bytes32 source,bytes32 scope,bytes32 payload,uint256 nonce)");
    IMarketScope public immutable amm;
    uint256 public nonce;
    uint64 public validUntil;
    uint64 public marketTime;
    uint64 public referenceTime;
    bytes32 public acceptedScope;
    event Pair(uint256 indexed nonce,bytes32 scope,bytes32 feedHash,bytes32 referenceHash,uint64 expires);
    constructor(IMarketScope parent) EIP712("Balanca.MarketLab","1") {
        require(parent.hedgeMandate()!=address(0),"binding");
        amm=parent;
    }
    function scope() public view returns (bytes32) {
        return keccak256(abi.encode(address(amm),amm.hedgeMandate(),amm.revision(),amm.roleEpoch(),amm.reporter(),amm.verifier()));
    }
    function current() external view returns (bool) {
        return !amm.paused() && block.timestamp<=validUntil && acceptedScope==scope();
    }
    function signer(bytes32 source,bytes32 context,bytes32 payload,bytes calldata signature) private view returns(address) {
        return ECDSA.recover(_hashTypedDataV4(keccak256(abi.encode(TYPEHASH,source,context,payload,nonce))),signature);
    }
    function close(uint256 a,uint256 b) private pure returns(bool) {
        return b>0 && (a>b?a-b:b-a)*100<=b;
    }
    function record(Feed calldata m,Reference calldata r,bytes calldata report,bytes calldata attestation) external {
        require(!amm.paused()&&m.depth>0&&r.sourceBlock!=0&&amm.reporter()!=amm.verifier(),"market");
        require(m.time>marketTime&&r.time>referenceTime&&m.time<=block.timestamp&&r.time<=block.timestamp,"time");
        uint64 end=(m.time<r.time?m.time:r.time)+30;
        require(block.timestamp<=end&&close(m.oracle,r.price)&&close(m.mark,m.oracle),"expired or divergent");
        bytes32 c=scope();
        bytes32 a=keccak256(abi.encode(m));
        bytes32 b=keccak256(abi.encode(r));
        require(signer(keccak256("Hyperliquid.Info"),c,a,report)==amm.reporter(),"reporter");
        require(signer(keccak256("HyperEVM.L1Read"),c,b,attestation)==amm.verifier(),"verifier");
        acceptedScope=c;
        validUntil=end;
        marketTime=m.time;
        referenceTime=r.time;
        emit Pair(nonce++,c,a,b,end);
    }
}
