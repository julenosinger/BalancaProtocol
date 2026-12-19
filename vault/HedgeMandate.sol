// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
interface IReserve {
    function hedgeMandate() external view returns(address);
    function riskUpdated() external;
    function treasury() external view returns(address);
    function paused() external view returns(bool);
    function revision() external view returns(uint256);
    function economicExposure() external view returns(uint256);
    function roleEpoch() external view returns(uint256);
    function guardian() external view returns(address);
    function verifier() external view returns(address);
    function exposure() external view returns(int256);
}
/// Permission registry only. Cannot transfer assets or authorize a HyperCore agent.
/// One market per immutable reserve and dedicated account.
contract HedgeMandate {
    IReserve public immutable vault;
    address public immutable account;
    address public reconciler;
    address public witness;
    uint256 public epoch;
    uint256 public maxPosition=type(uint128).max;
    uint256 public maxResidual=type(uint128).max;
    uint128 public minMargin=1;
    uint256 public dailyLimit=type(uint128).max;
    uint256 public dailyUsed;
    uint256 public day;
    uint256 public executionFees;
    bytes32 public attestation;
    uint256 public attestedAt;
    uint256 public sequence;
    bool public riskConfigured;
    uint256 public proposedAt;
    uint256 public proposalRevision;
    event MarginObserved(bytes32 indexed evidence,uint128 freeMargin,uint256 sequence);
    function marginDeficit() public view returns(bool){
        return position!=0 && margin<minMargin;
    }
    // Derived from current inventory and settled fills. Never count pending as filled.
    function riskBreach() public view returns(bool){
        return marginDeficit()||abs(position)>maxPosition||abs(residual())>maxResidual;
    }
    function _withinOrReducing(int256 beforeDelta,int256 afterDelta) private view returns(bool){
        if(abs(beforeDelta)<=maxResidual&&!marginDeficit())return abs(afterDelta)<=maxResidual;
        return abs(afterDelta)<abs(beforeDelta)&&(afterDelta==0||(beforeDelta>0)==(afterDelta>0));
    }
    // Check both ends of the possible fill interval. A swap cannot rely on
    // future execution, enlarge a breach, or turn a pending hedge into a reversal.
    function checkSwap(uint256 current,uint256 next) external view {
        require(msg.sender==address(vault)&&riskConfigured,"market only");
        int256 beforeDelta=int256(current)+position;
        int256 afterDelta=int256(next)+position;
        require(_withinOrReducing(beforeDelta,afterDelta),"residual exposure");
        if(active!=0){
            require(pending<0?afterDelta>=-pending:afterDelta<=-pending,"pending hedge");
            require(_withinOrReducing(beforeDelta+pending,afterDelta+pending),"projected residual");
        }
    }
    event Limits(uint128 positionCap,uint128 residualCap,uint128 marginFloor,uint128 dayCap);
    event Endorsed(bytes32 indexed key,address indexed witness);
    event Settlement(bytes32 indexed id,uint128 fee,int128 carry,uint128 margin,int256 reportedPosition,int256 residual);
    function residual() public view returns(int256){
        return int256(vault.economicExposure())+position;
    }
    function abs(int256 x) private pure returns(uint256){return uint256(x<0?-x:x);}
    function setRisk(uint128 positionCap,uint128 residualCap,uint128 marginFloor,uint128 dayCap) external {
        require(msg.sender==vault.treasury()&&vault.paused()&&active==0&&positionCap>0&&marginFloor>0&&dayCap>0,"risk");
        require(positionCap>=abs(position),"position");
        maxPosition=positionCap;maxResidual=residualCap;minMargin=marginFloor;dailyLimit=dayCap;
        riskConfigured=true;
        if(vault.hedgeMandate()==address(this))vault.riskUpdated();
        emit Limits(positionCap,residualCap,marginFloor,dayCap);
    }
    function rotateObserver(address observer,address second) external {
        require(msg.sender==vault.treasury()&&vault.paused()&&observer!=address(0)&&second!=address(0));
        require(observer!=msg.sender&&observer!=second&&observer!=account&&second!=account&&second!=operator&&observer!=operator);
        reconciler=observer;witness=second;operator=address(0);attestation=0;
        emit Mandate(address(0),0,0);
    }
    address public operator;
    uint64 public expiry;
    uint128 public maxOrder;
    int256 public position;
    int256 public pending;
    uint256 public margin;
    int256 public funding;
    uint256 public costs;
    bytes32 public active;
    mapping(bytes32=>bool) public used;
    event Mandate(address indexed operator,uint64 expiry,uint128 maxOrder);
    event Proposed(bytes32 indexed id,uint256 revision,int256 size);
    event Report(bytes32 indexed id,bytes32 indexed evidence,int256 fill,int256 remaining,bool closed);
    constructor(IReserve v,address dedicated,address observer){
        address owner=v.treasury();
        require(dedicated!=address(0)&&dedicated!=owner&&dedicated!=address(v));
        require(observer!=owner&&observer!=dedicated&&observer!=address(0));
        vault=v;account=dedicated;reconciler=observer;witness=v.guardian();require(observer!=witness&&dedicated!=witness,"witness");
    }
    function configure(address agent,uint64 until,uint128 cap) external {
        require(msg.sender==vault.treasury());
        require(agent==address(0)||(agent!=msg.sender&&agent!=account&&agent!=reconciler&&agent!=witness&&until>block.timestamp&&cap>0));
        epoch=vault.roleEpoch();operator=agent;expiry=until;maxOrder=cap;
        emit Mandate(agent,until,cap);
    }
    function propose(bytes32 id,uint256 version,int128 size) external {
        require(msg.sender==operator&&epoch==vault.roleEpoch()&&block.timestamp<expiry&&!vault.paused());
        require(version==vault.revision()&&active==0&&id!=0&&!used[id]);
        int256 delta=residual();
        require(riskConfigured&&vault.hedgeMandate()==address(this),"unbound mandate");
        require(abs(position+size)<=maxPosition,"position cap");
        require(!marginDeficit()||abs(position+size)<abs(position),"restore margin first");
        require(abs(delta+size)<abs(delta),"must reduce residual");
        uint256 today=block.timestamp/1 days;
        if(day!=today){day=today;dailyUsed=0;}
        dailyUsed+=abs(size);require(dailyUsed<=dailyLimit,"daily hedge limit");
        require(size!=0&&int256(size)<=int256(uint256(maxOrder))&&int256(size)>=-int256(uint256(maxOrder)));
        require(delta>0 ? size<0&&size>=-delta : size>0&&size<=-delta);
        used[id]=true;active=id;pending=size;
        proposalRevision=version;proposedAt=block.timestamp;
        vault.riskUpdated();
        emit Proposed(id,version,size);
    }
    // Two distinct identities must agree on the exact partial fill. This is still
    // an attested report. Only exchange observations can establish live positions.
    function _digest(bytes32 id,bytes32 evidence,int128 fill,uint128 fee,int128 carry,uint128 freeMargin,bool close) private view returns(bytes32){
        return keccak256(abi.encode(block.chainid,address(this),vault.roleEpoch(),sequence,id,evidence,fill,fee,carry,freeMargin,close));
    }
    function attestReport(bytes32 id,bytes32 evidence,int128 fill,uint128 fee,int128 carry,uint128 freeMargin,bool close) external {
        require(msg.sender==witness&&id==active&&id!=0&&msg.sender!=reconciler&&msg.sender!=operator,"witness");
        attestation=_digest(id,evidence,fill,fee,carry,freeMargin,close);
        attestedAt=block.timestamp;emit Endorsed(attestation,msg.sender);
    }
    function acknowledgeRisk() external {
        require(msg.sender==vault.treasury()&&vault.paused()&&active==0&&abs(residual())<=maxResidual);
        require(position==0||margin>=minMargin,"insufficient margin");
        require(!riskBreach(),"risk remains");
        emit RiskAcknowledged(sequence);
    }
    event RiskAcknowledged(uint256 sequence);
    // Recover margin after recapitalization without manufacturing a fill.
    // Separate domain, sequence, expiry and one-use evidence prevent replay.
    function _marginDigest(bytes32 evidence,uint128 freeMargin) private view returns(bytes32){
        return keccak256(abi.encode("margin",block.chainid,address(this),vault.roleEpoch(),sequence,evidence,freeMargin));
    }
    function attestMargin(bytes32 evidence,uint128 freeMargin) external {
        require(msg.sender==witness&&active==0&&evidence!=0&&!used[evidence],"margin witness");
        attestation=_marginDigest(evidence,freeMargin);attestedAt=block.timestamp;
        emit Endorsed(attestation,msg.sender);
    }
    function updateMargin(bytes32 evidence,uint128 freeMargin) external {
        require(msg.sender==reconciler&&active==0&&evidence!=0&&!used[evidence],"margin observer");
        require(block.timestamp<=attestedAt+300&&attestation==_marginDigest(evidence,freeMargin),"margin proof");
        used[evidence]=true;attestation=0;margin=freeMargin;sequence++;
        vault.riskUpdated();
        emit MarginObserved(evidence,freeMargin,sequence);
    }
    function report(bytes32 id,bytes32 evidence,int128 fill,uint128 fee,int128 carry,uint128 freeMargin,bool close) external {
        require(msg.sender==reconciler&&id!=0&&active==id&&evidence!=0&&!used[evidence]);
        require(pending>0?fill>=0&&fill<=pending:fill<=0&&fill>=pending);
        require(block.timestamp<=attestedAt+300&&attestation==_digest(id,evidence,fill,fee,carry,freeMargin,close),"missing independent witness");
        require(fill!=0||close,"empty report");attestation=0;sequence++;
        executionFees+=fee;
        used[evidence]=true;position+=fill;pending-=fill;costs+=fee;funding+=carry;margin=freeMargin;
        bool closed=close||pending==0;
        emit Report(id,evidence,fill,pending,closed);
        // Record every proven partial fill even if inventory moved or the
        // permission expired. Reconciliation remains possible during a pause.
        vault.riskUpdated();
        emit Settlement(id,fee,carry,freeMargin,position,residual());
        if(closed){active=0;pending=0;proposedAt=0;proposalRevision=0;}
    }
}
