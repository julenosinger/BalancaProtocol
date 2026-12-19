// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
interface IReserve {
    function base() external view returns(address);
    function usd() external view returns(address);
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
    // One immutable market per vault. The source clock, not the settlement
    // block, bounds protection. Partial fills and margin updates cannot roll it.
    uint256 public constant MAX_AGE=300;
    bytes32 public immutable marketId;
    struct Observation {
        address user;
        bytes32 market;
        uint256 next;
        int128 size;
        uint128 freeMargin;
        uint64 observedAt;
        bytes32 evidence;
    }
    Observation public first;
    uint256 private witnessEpoch;
    uint256 private observedEpoch;
    uint256 public positionAt;
    uint256 public marginAt;
    uint256 public lastObservation;
    uint256 private changedAt;
    event PositionWitnessed(bytes32 indexed evidence,uint256 indexed next,int128 size,uint128 freeMargin,uint64 observedAt);
    event PositionReconciled(address indexed user,bytes32 indexed market,uint256 indexed next,
        int256 previous,int128 size,uint128 freeMargin,uint64 start,uint64 end,bytes32 sourceA,bytes32 sourceB);
    event PositionInvalidated(address indexed by,uint256 sequence);

    function positionFresh() public view returns(bool) {
        return positionAt!=0 && observedEpoch==vault.roleEpoch() && block.timestamp<=positionAt+MAX_AGE;
    }
    function marginFresh() public view returns(bool) {
        return positionFresh() && marginAt!=0 && block.timestamp<=marginAt+MAX_AGE;
    }
    function _invalidate() private {
        positionAt=0; marginAt=0; attestation=0; delete first;
        emit PositionInvalidated(msg.sender,sequence);
    }
    // A warning may withdraw credit immediately. It never closes an order.
    function invalidatePosition() external {
        require(msg.sender==witness||msg.sender==reconciler||msg.sender==vault.guardian(),"observer");
        _invalidate(); changedAt=block.timestamp; sequence++;
        vault.riskUpdated();
    }
    function _validate(Observation calldata x) private view {
        require(active==0 && vault.hedgeMandate()==address(this),"settle order first");
        require(x.user==account && x.market==marketId && x.next==sequence+1,"observation identity");
        require(x.observedAt>lastObservation && x.observedAt>changedAt && x.observedAt<=block.timestamp
            && block.timestamp<=uint256(x.observedAt)+MAX_AGE,"observation time");
        require(x.evidence!=0&&!used[x.evidence],"spent evidence");
        require(witness!=reconciler && witness!=operator && reconciler!=operator
            && reconciler!=vault.treasury() && witness!=vault.treasury(),"separation");
    }
    function attestPosition(Observation calldata x) external {
        require(msg.sender==witness,"position witness");
        _validate(x);
        _invalidate();
        used[x.evidence]=true;
        first=x;
        lastObservation=x.observedAt;
        witnessEpoch=vault.roleEpoch();
        emit PositionWitnessed(x.evidence,x.next,x.size,x.freeMargin,x.observedAt);
        vault.riskUpdated();
    }

    // Hyperliquid L1Read.sol: only on HyperEVM, canonical WHYPE and native
    // HYPE perp. Check the instrument and unit again at every absolute reset.
    struct PerpAssetInfo {string coin;uint32 tableId;uint8 szDecimals;uint8 leverage;bool isolated;}
    function _hyper() private view returns(bool){
        return block.chainid==998||block.chainid==999;
    }
    function _perp() private view returns(uint16){return block.chainid==998?135:159;}
    function _read(address target,bytes memory args) private view returns(bytes memory data){
        bool ok;
        (ok,data)=target.staticcall(args);
        require(ok&&data.length>0,"L1Read unavailable");
    }
    function _nativePosition() private view returns(int256 size,uint128 free){
        (int64 lots,,,,)=abi.decode(_read(address(0x800),abi.encode(account,_perp())),(int64,uint64,int64,uint32,bool));
        (int64 equity,uint64 reserved,,)=abi.decode(_read(address(0x80f),abi.encode(uint32(0),account)),(int64,uint64,uint64,int64));
        int256 balance=int256(equity)-int256(uint256(reserved));
        return (int256(lots)*1e16,balance>0?uint128(uint256(balance)):0);
    }
    function nativeAligned() public view returns(bool){
        if(!_hyper())return true;
        (int256 size,uint128 free)=_nativePosition();
        return size==position&&(free>=minMargin||free>=margin);
    }
    function reconcilePosition(bytes32 expectedFirst,Observation calldata x) external {
        require(msg.sender==reconciler,"position reconciler");
        _validate(x);
        Observation memory a=first;
        require(a.evidence!=0 && a.evidence==expectedFirst && a.next==x.next && witnessEpoch==vault.roleEpoch()
            && a.size==x.size && block.timestamp<=uint256(a.observedAt)+MAX_AGE,"witness mismatch or expired");
        uint128 free=a.freeMargin<x.freeMargin?a.freeMargin:x.freeMargin;
        if(_hyper()){
            PerpAssetInfo memory instrument=abi.decode(_read(address(0x80a),abi.encode(uint32(_perp()))),(PerpAssetInfo));
            require(vault.base()==0x5555555555555555555555555555555555555555 &&
                keccak256(bytes(instrument.coin))==keccak256("HYPE") && instrument.szDecimals==2,"wrong market");
            (int256 actual,uint128 available)=_nativePosition();
            require(actual==x.size,"L1Read mismatch");
            if(available<free)free=available;
        }
        // Liquidations and external trades are facts even outside configured
        // limits. Never charge order volume, manufacture fills or book P&L.
        int256 previous=position;
        position=x.size; margin=free; sequence=x.next;
        positionAt=a.observedAt; marginAt=a.observedAt; lastObservation=x.observedAt;
        observedEpoch=witnessEpoch;
        used[x.evidence]=true; delete first; attestation=0;
        emit PositionReconciled(account,marketId,sequence,previous,x.size,free,a.observedAt,x.observedAt,a.evidence,x.evidence);
        vault.riskUpdated();
    }
    event MarginObserved(bytes32 indexed evidence,uint128 freeMargin,uint256 sequence);
    function marginDeficit() public view returns(bool){
        return !marginFresh() || margin<minMargin;
    }
    // Derived from current inventory and settled fills. Never count pending as filled.
    function riskBreach() public view returns(bool){
        return !marginFresh()||!nativeAligned()||marginDeficit()||abs(position)>maxPosition||abs(residual())>maxResidual;
    }
    function _withinOrReducing(int256 beforeDelta,int256 afterDelta) private view returns(bool){
        if(abs(beforeDelta)<=maxResidual&&!marginDeficit()&&abs(position)<=maxPosition)return abs(afterDelta)<=maxResidual;
        return abs(afterDelta)<abs(beforeDelta)&&(afterDelta==0||(beforeDelta>0)==(afterDelta>0));
    }
    // Check both ends of the possible fill interval. A swap cannot rely on
    // future execution, enlarge a breach, or turn a pending hedge into a reversal.
    function checkSwap(uint256 current,uint256 next) external view {
        require(msg.sender==address(vault)&&riskConfigured,"market only");
        require(marginFresh()&&nativeAligned(),"stale or divergent position");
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
        // A stale short earns no offset. Risk checks separately require a live observation.
        return int256(vault.economicExposure())+(position<0&&!positionFresh()?int256(0):position);
    }
    function abs(int256 x) private pure returns(uint256){return uint256(x<0?-x:x);}
    function setRisk(uint128 positionCap,uint128 residualCap,uint128 marginFloor,uint128 dayCap) external {
        require(msg.sender==vault.treasury()&&vault.paused()&&active==0&&positionCap>0&&marginFloor>0&&dayCap>0,"risk");
        require(positionCap>=abs(position),"position");
        maxPosition=positionCap;maxResidual=residualCap;minMargin=marginFloor;dailyLimit=dayCap;
        riskConfigured=true;
        emit Limits(positionCap,residualCap,marginFloor,dayCap);
        if(vault.hedgeMandate()==address(this))vault.riskUpdated();
    }
    function rotateObserver(address observer,address second) external {
        require(msg.sender==vault.treasury()&&vault.paused()&&observer!=address(0)&&second!=address(0));
        require(observer!=msg.sender&&observer!=second&&observer!=account&&second!=account&&second!=operator&&observer!=operator);
        require(second!=msg.sender,"separation");
        reconciler=observer;witness=second;operator=address(0);
        _invalidate(); changedAt=block.timestamp; sequence++;
        emit Mandate(address(0),0,0);
        if(vault.hedgeMandate()==address(this))vault.riskUpdated();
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
        marketId=keccak256(abi.encode("Balanca.Position.v1",block.chainid,address(v),v.base(),v.usd()));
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
        require(marginFresh()&&nativeAligned(),"stale or divergent position");
        bool cut=abs(position+size)<abs(position);
        require(abs(position+size)<=maxPosition||cut,"position cap");
        require(position==0||position+size==0||(position>0)==(position+size>0),"close before reversal");
        require(!marginDeficit()||cut,"restore margin first");
        require(abs(delta+size)<abs(delta),"must reduce residual");
        uint256 today=block.timestamp/1 days;
        if(day!=today){day=today;dailyUsed=0;}
        dailyUsed+=abs(size);require(dailyUsed<=dailyLimit,"daily hedge limit");
        require(size!=0&&int256(size)<=int256(uint256(maxOrder))&&int256(size)>=-int256(uint256(maxOrder)));
        require(delta>0 ? size<0&&size>=-delta : size>0&&size<=-delta);
        used[id]=true;active=id;pending=size;
        proposalRevision=version;proposedAt=block.timestamp;
        emit Proposed(id,version,size);
        vault.riskUpdated();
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
        require(marginFresh(),"refresh position");
        require(msg.sender==witness&&active==0&&evidence!=0&&!used[evidence],"margin witness");
        attestation=_marginDigest(evidence,freeMargin);attestedAt=block.timestamp;
        emit Endorsed(attestation,msg.sender);
    }
    function updateMargin(bytes32 evidence,uint128 freeMargin) external {
        require(marginFresh(),"refresh position");
        require(msg.sender==reconciler&&active==0&&evidence!=0&&!used[evidence],"margin observer");
        require(block.timestamp<=attestedAt+300&&attestation==_marginDigest(evidence,freeMargin),"margin proof");
        used[evidence]=true;attestation=0;margin=freeMargin;sequence++;changedAt=block.timestamp;
        emit MarginObserved(evidence,freeMargin,sequence);
        vault.riskUpdated();
    }
    function report(bytes32 id,bytes32 evidence,int128 fill,uint128 fee,int128 carry,uint128 freeMargin,bool close) external {
        require(msg.sender==reconciler&&id!=0&&active==id&&evidence!=0&&!used[evidence]);
        require(pending>0?fill>=0&&fill<=pending:fill<=0&&fill>=pending);
        require(block.timestamp<=attestedAt+300&&attestation==_digest(id,evidence,fill,fee,carry,freeMargin,close),"missing independent witness");
        require(fill!=0||close,"empty report");attestation=0;sequence++;
        executionFees+=fee;
        used[evidence]=true;position+=fill;pending-=fill;costs+=fee;funding+=carry;margin=freeMargin;
        bool closed=close||pending==0;
        changedAt=block.timestamp;
        // A paused settlement may be followed by an external liquidation.
        // Keep the order accounting, but demand a new absolute checkpoint.
        if(vault.paused())_invalidate();
        emit Report(id,evidence,fill,pending,closed);
        // Record every proven partial fill even if inventory moved or the
        // permission expired. Reconciliation remains possible during a pause.
        if(closed){active=0;pending=0;proposedAt=0;proposalRevision=0;}
        emit Settlement(id,fee,carry,freeMargin,position,residual());
        vault.riskUpdated();
    }
}
