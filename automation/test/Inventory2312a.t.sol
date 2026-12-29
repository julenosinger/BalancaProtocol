// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
// Test-only harness copied into a disposable Foundry tree in CI.
// Isolate the price calculation from proof collection and signer operations.
import {AtomicCore,IHedgeRisk} from "../src/generated/AtomicCore.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract InventoryFixtureToken is ERC20 {
    uint8 immutable precision;
    constructor(uint8 d) ERC20("Test", "T") {
        precision = d;
        _mint(msg.sender, 1000 ether);
    }
    function decimals() public view override returns(uint8) {return precision;}
}

contract InventoryFixturePool is AtomicCore {
    constructor(address w,address u) AtomicCore(w,u,msg.sender,address(11),address(12),address(13),0.04 ether,0.005 ether) {}
    function setFixtureMarket() external {
        referenceTime = uint64(block.timestamp);
        referencePrice = 67000000;
        market = Market(referencePrice,referencePrice,100 ether,referenceTime,4,4,2,0);
    }
}

contract InventoryCompatibilityTest is IHedgeRisk {
    InventoryFixturePool pool;
    InventoryFixtureToken w;
    InventoryFixtureToken u;
    uint128 constant UNIT = 0.001 ether;
    uint128 constant TARGET = 0.04 ether;

    // This stub only accepts the tested inventory range. The production
    // mandate and its separate risk tests are not replaced by this fixture.
    function vault() external view override returns(address){return address(pool);}
    function riskConfigured() external pure override returns(bool){return true;}
    function checkSwap(uint256 beforeAmount,uint256 next) external view override {
        require(msg.sender==address(pool)&&beforeAmount<=0.1 ether&&next<=0.1 ether);
    }
    function setUp() external {
        w=new InventoryFixtureToken(18);
        u=new InventoryFixtureToken(6);
        pool=new InventoryFixturePool(address(w),address(u));
        w.approve(address(pool),type(uint256).max);
        u.approve(address(pool),type(uint256).max);
        pool.bindMandate(this);
        pool.setLimits(0,0.1 ether,0.2 ether,0.06 ether,0.02 ether);
        pool.resume();
        pool.setFixtureMarket();
    }
    function testProportionalDepositAndWithdrawalKeepTarget() external {
        pool.deposit(address(w),TARGET);
        pool.deposit(address(u),2680000);
        uint256 book=67000-67;
        uint256 min=(book*9950+9999)/10000;
        AtomicCore.Quote memory first=pool.quote(false,UNIT);
        require(first.output>=min);
        pool.deposit(address(w),TARGET);
        pool.deposit(address(u),2680000);
        require(pool.target()==TARGET&&pool.economicExposure()==2*TARGET);
        require(pool.quote(false,UNIT).output<min);
        require(pool.quote(true,UNIT).output==UNIT);
        pool.withdraw(address(w),TARGET,false);
        pool.withdraw(address(u),2680000,false);
        require(pool.target()==TARGET&&pool.quote(false,UNIT).output==first.output);
        (uint256 actual,uint256 tracked)=pool.reconcile(address(w));
        require(actual==tracked&&tracked==TARGET);
        (actual,tracked)=pool.reconcile(address(u));
        require(actual==tracked&&tracked==2680000);
    }
    function testFuzzInventoryPenaltyOnSyntheticExcess(uint128 raw) external {
        pool.deposit(address(w),2*TARGET);
        pool.deposit(address(u),6000000);
        uint128 n=uint128(1e14+raw%(pool.maxSize()-1e14+1));
        AtomicCore.Quote memory q=pool.quote(false,n);
        require(q.price==67000000*9887/10000);
        uint256 externalGross=uint256(n)*67000000/1 ether;
        uint256 book=externalGross-(externalGross+999)/1000;
        require(q.output<(book*9950+9999)/10000);
        require(q.input==n&&pool.quote(true,n).output==n);
    }
}
