// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Evidence} from "./Evidence.sol";
import {Inventory} from "./Inventory.sol";

abstract contract ShareVault is ERC20,ReentrancyGuard,Evidence {
    using SafeERC20 for IERC20;
    IERC20 public immutable base;
    IERC20 public immutable usd;
    uint256 public x;
    uint256 public y;
    uint256 public lifetimeFees;
    bytes32 public constant JOIN=keccak256("Public bilateral entry");
    event Joined(address indexed owner,uint256 shares,uint256 amountBase,uint256 amountUSD,uint256 revision);
    event Exited(address indexed owner,uint256 shares,uint256 amountBase,uint256 amountUSD,uint256 revision);

    constructor(address[8] memory roles,address[] memory excluded)
        ERC20("PROMMX Liquidity Provider Token","PMX-LP") Evidence(roles,excluded)
    {
        address a=roles[0];
        address b=roles[1];
        require((block.chainid==99901&&a==0xbA876237B0F021A6c6D852d6c26E107997cC5E81&&
            b==0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65)||
            (block.chainid==99801&&a==0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234&&
            b==0x7D29d8047B905000459c0E80c34a26CeedcB47b2),"pair");
        require(IERC20Metadata(a).decimals()==18&&IERC20Metadata(b).decimals()==6,"precision");
        base=IERC20(a);
        usd=IERC20(b);
    }

    function _update(address from,address to,uint256 amount) internal virtual override {
        require(to!=address(this),"locked shares");
        super._update(from,to,amount);
    }

    // Donations never enter reserves or the share denominator.
    function _move(IERC20 asset,address from,address to,uint256 value) internal {
        if(value==0) return;
        uint256 a=asset.balanceOf(from);
        uint256 b=asset.balanceOf(to);
        if(from==address(this)) asset.safeTransfer(to,value);
        else asset.safeTransferFrom(from,to,value);
        require(asset.balanceOf(from)==a-value&&asset.balanceOf(to)==b+value,"inexact transfer");
    }

    function _backed() internal view {
        require(x<=type(uint128).max&&y<=type(uint128).max&&base.balanceOf(address(this))>=x&&
            usd.balanceOf(address(this))>=y,"reserves");
    }

    function previewJoin(uint128 maxBase,uint128 maxUSD,uint128 price) public view
        returns(uint256 shares,uint256 a,uint256 b)
    {
        uint256 s=totalSupply();
        if(s==0) {
            require(price!=0,"price");
            a=Math.min(maxBase,Math.mulDiv(maxUSD,1e18,price));
            b=Inventory.up(a,price,1e18);
            require(b*1e18<=Math.mulDiv(a*price,10050,10000),"seed rounding");
            shares=a;
        } else {
            shares=Math.min(Math.mulDiv(maxBase,s,x),Math.mulDiv(maxUSD,s,y));
            a=Inventory.up(shares,x,s);
            b=Inventory.up(shares,y,s);
        }
        require(shares!=0&&a!=0&&b!=0&&a<=maxBase&&b<=maxUSD,"dust");
    }

    function firmJoin(uint128 maxBase,uint128 maxUSD,Inventory.Frame calldata f,bytes[4] calldata sig)
        public view returns(uint256 shares,uint256 a,uint256 b)
    {
        _verify(f,sig,JOIN);
        _backed();
        require(f.pricedSize==0&&(totalSupply()!=0||f.infoPosition==0),"entry position");
        (shares,a,b)=previewJoin(maxBase,maxUSD,f.oracle);
        uint256 cover=Inventory.coverage(f);
        int256 residual=int256(x+a)+f.infoPosition;
        require(cover!=0&&residual<=int256(cover)&&residual>=-int256(cover),"coverage");
    }

    function join(uint128 maxBase,uint128 maxUSD,uint256 minShares,uint64 deadline,
        Inventory.Frame calldata f,bytes[4] calldata sig) external nonReentrant returns(uint256 shares)
    {
        require(minShares!=0&&block.timestamp<=deadline,"limits");
        uint256 a;
        uint256 b;
        (shares,a,b)=firmJoin(maxBase,maxUSD,f,sig);
        require(shares>=minShares,"dilution");
        ++capitalRevision;
        _move(base,msg.sender,address(this),a);
        _move(usd,msg.sender,address(this),b);
        x+=a;
        y+=b;
        _mint(msg.sender,shares);
        lastSource=f.second;
        _backed();
        emit Joined(msg.sender,shares,a,b,++revision);
    }

    function previewExit(uint256 shares) public view returns(uint256 a,uint256 b) {
        uint256 s=totalSupply();
        require(shares!=0&&shares<=s,"shares");
        a=Math.mulDiv(shares,x,s);
        b=Math.mulDiv(shares,y,s);
        require(a!=0||b!=0,"dust");
    }

    // Only the holder can burn. Pausing the market never suspends redemption.
    function exit(uint256 shares,uint256 minBase,uint256 minUSD,uint256 expected,uint64 deadline)
        external nonReentrant returns(uint256 a,uint256 b)
    {
        require(expected==capitalRevision&&block.timestamp<=deadline,"changed");
        (a,b)=previewExit(shares);
        require(a>=minBase&&b>=minUSD,"minimum");
        _burn(msg.sender,shares);
        x-=a;
        y-=b;
        ++revision;
        ++capitalRevision;
        _move(base,address(this),msg.sender,a);
        _move(usd,address(this),msg.sender,b);
        _backed();
        emit Exited(msg.sender,shares,a,b,revision);
    }
}
