// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
interface IReserve {
    function treasury() external view returns(address);
    function paused() external view returns(bool);
    function revision() external view returns(uint256);
    function exposure() external view returns(int256);
}
/// Permission registry only. Cannot transfer assets or authorize a HyperCore agent.
/// One market per immutable reserve and dedicated account.
contract HedgeMandate {
    IReserve public immutable vault;
    address public immutable account;
    address public immutable reconciler;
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
        vault=v;account=dedicated;reconciler=observer;
    }
    function configure(address agent,uint64 until,uint128 cap) external {
        require(msg.sender==vault.treasury());
        require(agent==address(0)||(agent!=msg.sender&&agent!=account&&agent!=reconciler&&until>block.timestamp&&cap>0));
        operator=agent;expiry=until;maxOrder=cap;
        emit Mandate(agent,until,cap);
    }
    function propose(bytes32 id,uint256 version,int128 size) external {
        require(msg.sender==operator&&block.timestamp<expiry&&!vault.paused());
        require(version==vault.revision()&&active==0&&id!=0&&!used[id]);
        int256 delta=vault.exposure()+position;
        require(size!=0&&int256(size)<=int256(uint256(maxOrder))&&int256(size)>=-int256(uint256(maxOrder)));
        require(delta>0 ? size<0&&size>=-delta : size>0&&size<=-delta);
        used[id]=true;active=id;pending=size;
        emit Proposed(id,version,size);
    }
    /// The designated observer is trusted. This is a report, never an exchange proof.
    function report(bytes32 id,bytes32 evidence,int128 fill,uint128 fee,int128 carry,uint128 freeMargin,bool close) external {
        require(msg.sender==reconciler&&id!=0&&active==id&&evidence!=0&&!used[evidence]);
        require(pending>0?fill>=0&&fill<=pending:fill<=0&&fill>=pending);
        used[evidence]=true;position+=fill;pending-=fill;costs+=fee;funding+=carry;margin=freeMargin;
        bool closed=close||pending==0;
        emit Report(id,evidence,fill,pending,closed);
        if(closed){active=0;pending=0;}
    }
}
