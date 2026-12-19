// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {ReserveVault} from "./ReserveVault.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// Experimental. Prices are micro-USDC per whole base. Quantities are atomic.
contract BalancaAMM is ReserveVault {
    struct Market {
        uint128 oracle; uint128 mark; uint128 depth; uint64 time;
        uint16 spread; uint16 volatility; uint16 slippage; int16 funding;
    }
    struct Quote { uint128 input; uint128 output; uint128 fee; uint128 price; int256 exposure; uint256 version; }
    address public immutable reporter;
    address public immutable verifier;
    uint128 public immutable target;
    uint128 public immutable maxSize;
    uint256 public constant FEE=10;
    Market public market;
    uint128 public consumed;
    uint128 public referencePrice;
    uint64 public referenceTime;
    mapping(address=>uint256) public nonces;
    event Observation(uint256 indexed revision,Market sample);
    event Swap(bytes32 indexed id,address indexed trader,bool buy,uint128 size,Quote quote);
    event HedgeRequested(bytes32 indexed id,int256 exposure,uint256 revision);

    constructor(address a,address b,address owner,address stop,address feed,address independent,
                uint128 goal,uint128 bound) ReserveVault(a,b,owner,stop) {
        require(feed!=independent&&feed!=address(0)&&independent!=address(0)&&bound>0,"roles");
        require(feed!=owner&&independent!=owner&&stop!=feed&&stop!=independent,"separation");
        reporter=feed;verifier=independent;target=goal;maxSize=bound;
        _pause();
    }
    function attest(uint128 price,uint64 time) external nonReentrant {
        require(msg.sender==verifier&&price>0&&time>referenceTime&&time<=block.timestamp,"attestation");
        referencePrice=price;referenceTime=time;revision++;
    }
    function observe(Market calldata m) external nonReentrant {
        require(msg.sender==reporter&&m.time>market.time&&m.time<=block.timestamp,"report");
        require(m.oracle>0&&m.mark>0&&m.depth>0,"market");
        market=m;consumed=0;emit Observation(++revision,m);
    }
    function _close(uint256 p,uint256 q) private pure returns(bool){
        return (p>q?p-q:q-p)*10000<=q*100;
    }
    function exposure() public view returns(int256){
        return int256(uint256(ledger[base].reserves))-int256(uint256(target));
    }
    function quote(bool buy,uint128 size) public view returns(Quote memory q){
        Market memory m=market;
        require(m.time!=0&&referenceTime!=0&&block.timestamp<=uint256(m.time)+30&&
            block.timestamp<=uint256(referenceTime)+30,"stale");
        require(_close(m.oracle,referencePrice)&&_close(m.mark,m.oracle),"divergence");
        require(size>0&&size<=maxSize&&size<=m.depth-consumed,"size");
        int256 change=int256(uint256(size));
        q.exposure=exposure()+(buy?-change:change);
        uint256 skew=Math.min(100,uint256(q.exposure<0?-q.exposure:q.exposure)*50/maxSize);
        uint256 carry=uint256(m.funding<0?-int256(m.funding):int256(m.funding));
        uint256 edge=(uint256(m.spread)+1)/2+m.volatility+m.slippage+carry+
            Math.ceilDiv(uint256(size)*30,m.depth-consumed)+4;
        if((buy&&q.exposure<0)||(!buy&&q.exposure>0))edge+=skew;
        require(edge<=500,"risk");
        uint256 mid=(uint256(m.oracle)+m.mark)/2;
        uint256 price=buy?Math.ceilDiv(mid*(10000+edge),10000):mid*(10000-edge)/10000;
        uint256 value=Math.mulDiv(size,price,unit,buy?Math.Rounding.Ceil:Math.Rounding.Floor);
        require(value>1&&price<=type(uint128).max&&value<=type(uint128).max,"dust or overflow");
        q.price=uint128(price);q.fee=uint128(Math.ceilDiv(value*FEE,10000));
        q.input=buy?uint128(value)+q.fee:size;
        q.output=buy?size:uint128(value)-q.fee;
        require(buy?available(base)>=size:available(usd)>=value,"liquidity");
        q.version=revision;
    }
    function swap(bool buy,uint128 size,uint128 maxIn,uint128 minOut,uint64 deadline,uint256 version,uint256 nonce)
        external whenNotPaused nonReentrant returns(bytes32 id){
        require(block.timestamp<=deadline&&deadline<=block.timestamp+30&&minOut>0,"expiry");
        require(version==revision&&nonce==nonces[msg.sender]++,"replay");
        Quote memory q=quote(buy,size);
        require(q.input<=maxIn&&q.output>=minOut,"slippage");
        consumed+=size;
        id=keccak256(abi.encode(block.chainid,address(this),msg.sender,nonce));
        _move(buy?usd:base,msg.sender,q.input,true);
        if(buy){ledger[base].reserves-=size;ledger[usd].reserves+=q.input-q.fee;}
        else {ledger[base].reserves+=size;ledger[usd].reserves-=q.output+q.fee;}
        ledger[usd].fees+=q.fee;
        _move(buy?base:usd,msg.sender,q.output,false);
        require(!paused(),"paused");
        _record(base);_record(usd);
        emit Swap(id,msg.sender,buy,size,q);
        emit HedgeRequested(id,q.exposure,revision);
    }
}
