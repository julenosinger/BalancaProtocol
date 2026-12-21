// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";

interface IVaultScope {
    function roleEpoch() external view returns (uint256);
    function revision() external view returns (uint256);
    function treasury() external view returns (address);
    function hedgeMandate() external view returns (address);
}
interface IMandateScope {
    function vault() external view returns (IVaultScope);
    function account() external view returns (address);
    function marketId() external view returns (bytes32);
    function witness() external view returns (address);
    function reconciler() external view returns (address);
    function operator() external view returns (address);
    function sequence() external view returns (uint256);
    function lastObservation() external view returns (uint256);
    function active() external view returns (bytes32);
    function used(bytes32) external view returns (bool);
    function first() external view returns (address,bytes32,uint256,int128,uint128,uint64,bytes32);
}

// Laboratory only. Reads the existing scope but cannot grant trading credit,
// change V4 state, transfer funds or turn a submitted envelope into finality.
contract AtomicObservation is EIP712 {
    IMandateScope public immutable mandate;
    uint256 public immutable parentSequence;
    uint256 public sequence;
    uint256 public lastTime;
    uint256 public validUntil;
    uint256 private recordedRevision;
    mapping(bytes32 => bool) public spent;

    struct Sample {
        bytes32 source;
        bytes32 evidence;
        bytes32 predecessor;
        uint64 time;
        int128 size;
        uint128 free;
    }
    bytes32 constant TYPE = keccak256("Sample(bytes32 scope,bytes32 source,bytes32 evidence,bytes32 predecessor,uint64 time,int128 size,uint128 free)");
    event Pair(uint256 indexed sequence, bytes32 indexed scope, bytes32 first, bytes32 second, int128 size, uint128 free, uint256 validUntil);

    constructor(IMandateScope m) EIP712("Balanca.ObservationLab","1") {
        mandate=m;
        require(m.vault().hedgeMandate()==address(m),"link");
        parentSequence=m.sequence();
        sequence=parentSequence;
        lastTime=m.lastObservation();
    }
    function scope() public view returns (bytes32) {
        IVaultScope v=mandate.vault();
        return keccak256(abi.encode(address(v),address(mandate),mandate.marketId(),mandate.account(),
            sequence+1,v.roleEpoch(),v.revision(),mandate.witness(),mandate.reconciler()));
    }
    function digest(bytes32 context, Sample calldata x) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(TYPE,context,x.source,x.evidence,x.predecessor,x.time,x.size,x.free)));
    }
    function current() external view returns (bool) {
        return validUntil!=0 && block.timestamp<=validUntil && mandate.sequence()==parentSequence
            && mandate.vault().revision()==recordedRevision && mandate.active()==0;
    }
    function record(Sample calldata a, bytes calldata wa, Sample calldata b, bytes calldata rb) external {
        (,,,,,,bytes32 pending)=mandate.first();
        require(mandate.sequence()==parentSequence && mandate.active()==0 && pending==0,"recover V4");
        require(a.time>lastTime && a.time>mandate.lastObservation() && b.time>a.time && b.time<=block.timestamp
            && block.timestamp<=uint256(a.time)+300,"expired or unordered");
        require(a.source==keccak256("Hyperliquid.Info") && b.source==keccak256("HyperEVM.L1Read"),"source");
        require(a.size==b.size && a.evidence!=0 && b.evidence!=0 && a.evidence!=b.evidence
            && !spent[a.evidence] && !spent[b.evidence] && !mandate.used(a.evidence) && !mandate.used(b.evidence),"evidence");
        bytes32 context=scope();
        bytes32 first=digest(context,a);
        require(a.predecessor==0 && b.predecessor==first,"link");
        address w=ECDSA.recover(first,wa);
        address r=ECDSA.recover(digest(context,b),rb);
        address owner=mandate.vault().treasury();
        require(w!=r && w==mandate.witness() && r==mandate.reconciler() && w!=owner && r!=owner
            && w!=mandate.operator() && r!=mandate.operator(),"roles");
        spent[a.evidence]=true;
        spent[b.evidence]=true;
        lastTime=b.time;
        recordedRevision=mandate.vault().revision();
        validUntil=uint256(a.time)+300;
        emit Pair(++sequence,context,a.evidence,b.evidence,a.size,a.free<b.free?a.free:b.free,validUntil);
    }
}
