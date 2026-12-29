// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

// WHYPE amounts use 18 decimals. USD and prices use six. All charges round against the taker.
library Inventory {
    uint256 internal constant W = 1e18;
    uint256 internal constant D = 10000;
    uint256 internal constant FEE = 10;
    uint256 internal constant LIMIT = 50;

    struct Frame {
        uint256 revision;
        bytes32 action;
        uint64 observed;
        uint64 validUntil;
        uint64 height;
        bytes32 anchor;
        uint32 sourceChain;
        uint16 asset;
        uint64 first;
        uint64 second;
        bytes32 infoBlock;
        bytes32 readBlock;
        bytes32 book;
        bytes32 candles;
        uint128 bestBid;
        uint128 bestAsk;
        uint128 pricedSize;
        uint128 bid;
        uint128 ask;
        uint128 oracle;
        uint128 bidDepth;
        uint128 askDepth;
        int128 infoPosition;
        int128 readPosition;
        uint128 freeInfo;
        uint128 freeRead;
        uint128 hedgeDepth;
        uint128 openOrders;
        uint16 volatilityBps;
        uint16 costBps;
        uint16 marginBps;
    }

    struct Quote {
        uint256 capacity;
        uint256 input;
        uint256 output;
        uint256 poolFee;
        uint256 skewBps;
        uint256 impactBps;
        uint256 riskBps;
        uint256 bookBound;
    }

    function up(uint256 a, uint256 b, uint256 d) internal pure returns (uint256) {
        return Math.mulDiv(a,b,d,Math.Rounding.Ceil);
    }

    // Hold 50% of marked NAV in spot. This is an allocation target, never a hedge.
    function inventory(uint256 x,uint256 y,uint256 price) internal pure returns(uint256 target,int256 skew) {
        uint256 a=x*price;
        uint256 b=y*W;
        if(a+b==0) return (0,0);
        target=(a+b)/(2*price);
        skew=a>=b ? int256(Math.mulDiv(a-b,D,a+b)) : -int256(Math.mulDiv(b-a,D,a+b));
    }

    function coverage(Frame memory f) internal pure returns(uint256) {
        uint256 margin=Math.min(f.freeInfo,f.freeRead);
        uint256 cost=uint256(f.volatilityBps)+f.costBps;
        // The hedge must cover the residual, not merely the taker's VWAP.
        // Charge the entire approved band and restrict both directions to attested depth.
        if(f.oracle==0||f.marginBps==0) return 0;
        uint256 ceiling=up(f.oracle,D+LIMIT,D);
        uint256 executable=Math.min(f.hedgeDepth,Math.min(f.bidDepth,f.askDepth));
        return Math.min(executable,Math.mulDiv(margin,W*D,ceiling*(f.marginBps+cost)));
    }

    // A new trade must fit BOTH a verified order-book band and the segregated hedge mandate.
    // The full spot balance enters residual risk. No margin credits in the cash vault.
    function quote(uint256 x,uint256 y,Frame memory f,bool buy,uint256 size) internal pure returns(Quote memory q) {
        if(x==0||y==0||f.openOrders!=0||f.infoPosition!=f.readPosition) return q;
        uint256 cover=coverage(f);
        uint256 cost=uint256(f.volatilityBps)+f.costBps;
        int256 residual=int256(x)+f.infoPosition;
        if(cover==0||residual>int256(cover)||residual< -int256(cover)) return q;
        uint256 room=uint256(int256(cover)+(buy?residual:-residual));
        (,int256 skew)=inventory(x,y,f.oracle);
        int256 adverse=buy?-skew:skew;
        if(adverse>0) q.skewBps=up(uint256(adverse),20,D);
        q.riskBps=cost+q.skewBps;
        if(q.riskBps+FEE>=LIMIT) return q;
        // The signed side price uses only levels needed for this size.
        // Keep at least one atomic unit in each reserve. No amount constant.
        uint256 liquidity=buy ? x : Math.mulDiv(y,W,f.bid);
        uint256 available=buy ? x-1 : Math.mulDiv(y-1,W,f.bid);
        uint256 depth=buy ? f.askDepth : f.bidDepth;
        uint256 scale=Math.min(depth,liquidity);
        uint256 budget=LIMIT-FEE-q.riskBps;
        // impact in bp = ceil(size * 100 / scale). Keep headroom for integer rounding. The final rounded book bound remains mandatory.
        if(budget<=1||scale==0) return q;
        q.capacity=Math.min(Math.min(Math.min(room,f.hedgeDepth),available),Math.mulDiv(scale,budget-1,100));
        if(size==0||size>q.capacity) return q;
        q.impactBps=up(size,100,scale);
        uint256 p=buy ? f.ask : f.bid;
        uint256 notional=buy ? up(size,p,W) : Math.mulDiv(size,p,W);
        if(notional==0) return q;
        q.poolFee=up(notional,FEE,D);
        uint256 charge=up(notional,q.riskBps+q.impactBps,D)+q.poolFee;
        if(buy) {
            q.bookBound=Math.mulDiv(size,p*(D+LIMIT),W*D);
            if(notional+charge>q.bookBound) return q;
            q.input=notional+charge;
            q.output=size;
        } else {
            q.bookBound=up(size,p*(D-LIMIT),W*D);
            if(charge>=notional||notional-charge<q.bookBound) return q;
            q.input=size;
            q.output=notional-charge;
        }
    }
}
