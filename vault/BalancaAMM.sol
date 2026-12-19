// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {ReserveVault} from "./ReserveVault.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

interface IHedgeRisk {
    function vault() external view returns(address);
    function riskConfigured() external view returns(bool);
    function checkSwap(uint256 current,uint256 next) external view;
}

/// Experimental. Prices are micro-USDC per whole base. Quantities are atomic.
contract BalancaAMM is ReserveVault {
    struct Market {
        uint128 oracle; uint128 mark; uint128 depth; uint64 time;
        uint16 spread; uint16 volatility; uint16 slippage; int16 funding;
    }
    struct Quote { uint128 input; uint128 output; uint128 fee; uint128 price; int256 exposure; uint256 version; }
    address public reporter;
    address public verifier;
    uint128 public immutable target;
    uint128 public immutable maxSize;
    uint256 public constant FEE=10;
    uint128 public minInventory;
    uint128 public maxInventory;
    uint128 public maxGrossExposure;
    uint128 public maxSkew;
    uint256 public dailyVolumeLimit;
    uint256 public dailyVolume;
    uint256 public volumeDay;
    IHedgeRisk public hedgeMandate;
    event MandateBound(address indexed mandate);
    // One mandate for the life of this market. A fresh, empty mandate must never
    // be used to forget outstanding orders or a reported position.
    function bindMandate(IHedgeRisk mandate) external onlyTreasury whenPaused {
        require(address(hedgeMandate)==address(0)&&address(mandate).code.length>0,"already bound or no code");
        require(mandate.vault()==address(this)&&mandate.riskConfigured(),"invalid mandate");
        hedgeMandate=mandate;revision++;
        emit MandateBound(address(mandate));
    }
    function riskUpdated() external {
        require(msg.sender==address(hedgeMandate),"mandate only");
        revision++;
    }
    event Risk(uint128 floor,uint128 ceiling,uint128 gross,uint128 skew,uint256 daily);
    function _distinct(address a) internal view override returns(bool){
        return super._distinct(a)&&a!=reporter&&a!=verifier;
    }
    function setSources(address feed,address independent) external onlyTreasury whenPaused {
        require((feed==reporter||_distinct(feed))&&(independent==verifier||_distinct(independent))&&feed!=independent,"separation");
        reporter=feed;verifier=independent;delete market;referenceTime=0;referencePrice=0;
        _changed("reporter",feed);emit Permission("verifier",independent,roleEpoch);
    }
    function setLimits(uint128 floor,uint128 ceiling,uint128 gross,uint128 skew,uint256 daily) external onlyTreasury whenPaused {
        require(floor<=target&&target<=ceiling&&ceiling<=gross&&skew>0&&daily>=maxSize,"invalid limits");
        minInventory=floor;maxInventory=ceiling;maxGrossExposure=gross;maxSkew=skew;dailyVolumeLimit=daily;
        uint256 current=ledger[base].reserves;
        if(current>0)_inventory(current,true);
        emit Risk(floor,ceiling,gross,skew,daily);revision++;
    }
    // Base units held, without credit for a trader's claim about an external position.
    function economicExposure() public view returns(uint256){return ledger[base].reserves;}
    function _inventory(uint256 next,bool reducing) internal view override {
        require(next<=maxInventory&&next<=maxGrossExposure,"inventory ceiling");
        if(reducing)require(next>=minInventory,"inventory floor");
    }
    function _risk(bool buy,uint128 size) internal view {
        uint256 current=economicExposure();
        require(!buy||size<=current,"liquidity");
        uint256 next=buy?current-size:current+size;
        _inventory(next,true);
        require(address(hedgeMandate)!=address(0),"bind risk mandate");
        hedgeMandate.checkSwap(current,next);
        require((next>target?next-target:target-next)<=maxSkew,"inventory skew");
        require((volumeDay==block.timestamp/1 days?dailyVolume:0)+size<=dailyVolumeLimit,"daily limit");
    }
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
        require(_distinct(feed)&&_distinct(independent),"source identity");
        uint256 ceiling=Math.min(type(uint128).max,uint256(goal)*2+uint256(bound)*2);
        maxInventory=uint128(ceiling);maxGrossExposure=maxInventory;maxSkew=maxInventory;dailyVolumeLimit=uint256(bound)*100;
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
        _risk(buy,size);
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
        uint256 day=block.timestamp/1 days;
        if(volumeDay!=day){volumeDay=day;dailyVolume=0;}
        dailyVolume+=size;
        consumed+=size;
        id=keccak256(abi.encode(block.chainid,address(this),msg.sender,nonce));
        _move(buy?usd:base,msg.sender,q.input,true);
        if(buy){ledger[base].reserves-=size;ledger[usd].reserves+=q.input-q.fee;}
        else {ledger[base].reserves+=size;ledger[usd].reserves-=q.output+q.fee;}
        ledger[usd].fees+=q.fee;
        _move(buy?base:usd,msg.sender,q.output,false);
        require(!paused()&&version==revision,"paused or risk changed");
        _record(base);_record(usd);
        emit Swap(id,msg.sender,buy,size,q);
        emit HedgeRequested(id,q.exposure,revision);
    }
}
