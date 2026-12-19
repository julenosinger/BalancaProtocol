// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20,IERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

/// Closed capital. External treasury owns the inventory. Donations are unallocated.
abstract contract ReserveVault is ReentrancyGuard, Pausable {
    using SafeERC20 for IERC20;
    struct Ledger { uint128 reserves; uint128 committed; uint128 hedge; uint128 fees; }
    mapping(address => Ledger) public ledger;
    address public treasury;
    address public guardian;
    address public recoveryAdmin;
    address public proposedTreasury;
    uint64 public availableAt;
    bool public recovery;
    uint256 public roleEpoch;
    event Permission(bytes32 indexed role,address indexed account,uint256 epoch);
    event TransferProposed(address indexed candidate,uint64 availableAt,bool recovery);
    function _distinct(address a) internal view virtual returns(bool) {
        return a!=address(0)&&a!=address(this)&&a!=base&&a!=usd&&a!=treasury&&a!=guardian&&a!=recoveryAdmin;
    }
    function _changed(bytes32 role,address a) internal {
        revision++; emit Permission(role,a,++roleEpoch);
        proposedTreasury=address(0);availableAt=0;recovery=false;
    }
    function setGuardians(address stop,address backup) external onlyTreasury whenPaused {
        require((stop==guardian||_distinct(stop))&&(backup==recoveryAdmin||_distinct(backup))&&backup!=address(0)&&stop!=backup,"roles");
        guardian=stop;recoveryAdmin=backup;_changed("guardians",stop);
        emit Permission("recovery",backup,roleEpoch);
    }
    function proposeTreasury(address candidate) external whenPaused {
        require(msg.sender==treasury||msg.sender==recoveryAdmin,"admin");
        require(_distinct(candidate),"unsafe role");
        proposedTreasury=candidate;recovery=msg.sender!=treasury;
        availableAt=uint64(block.timestamp+(recovery?7 days:2 days));
        emit TransferProposed(candidate,availableAt,recovery);
    }
    function approveRecovery() external whenPaused {
        require(msg.sender==guardian&&recovery&&proposedTreasury!=address(0),"guardian");
        recovery=false;revision++;
    }
    function cancelRotation() public {
        require(msg.sender==guardian||msg.sender==treasury,"guardian");
        _changed("cancelled",msg.sender);
    }
    function acceptTreasury() external whenPaused {
        require(msg.sender==proposedTreasury&&!recovery&&block.timestamp>=availableAt&&_distinct(msg.sender),"timelock");
        treasury=msg.sender;_changed("treasury",msg.sender);
    }
    function _inventory(uint256 next,bool reducing) internal view virtual;
    address public immutable base;
    address public immutable usd;
    uint256 public immutable unit;
    uint256 public revision;
    event Capital(address indexed token, uint256 indexed revision, Ledger balances);
    modifier onlyTreasury(){require(msg.sender==treasury,"treasury");_;}
    modifier asset(address t){require(t==base||t==usd,"asset");_;}
    constructor(address a,address b,address owner,address stop){
        require(a!=b&&a!=owner&&a!=stop&&b!=owner&&b!=stop&&owner!=address(0)&&stop!=address(0)&&owner!=stop,"setup");
        uint8 d=IERC20Metadata(a).decimals();
        require(d<=18 && IERC20Metadata(b).decimals()==6,"decimals");
        base=a; usd=b; unit=10**d; treasury=owner; guardian=stop;
    }
    function pause() external {require(msg.sender==guardian||msg.sender==treasury,"guardian");_pause();revision++;}
    function resume() external onlyTreasury {require(proposedTreasury==address(0),"pending rotation");_unpause();revision++;}
    function available(address t) public view asset(t) returns(uint128){
        Ledger memory l=ledger[t];return l.reserves-l.committed-l.hedge;
    }
    function reconcile(address t) public view asset(t) returns(uint256 actual,uint256 tracked){
        actual=IERC20(t).balanceOf(address(this));
        tracked=uint256(ledger[t].reserves)+ledger[t].fees;
    }
    function _record(address t) internal {
        (uint256 actual,uint256 tracked)=reconcile(t);
        require(actual>=tracked,"deficit");
        emit Capital(t,++revision,ledger[t]);
    }
    function _move(address t,address party,uint256 amount,bool inbound) internal {
        require(amount>0&&party!=address(this),"amount");
        IERC20 token=IERC20(t);
        uint256 beforeSelf=token.balanceOf(address(this));
        uint256 beforeParty=token.balanceOf(party);
        if(inbound) token.safeTransferFrom(party,address(this),amount);
        else token.safeTransfer(party,amount);
        uint256 afterSelf=token.balanceOf(address(this));
        uint256 afterParty=token.balanceOf(party);
        require(inbound ? afterSelf==beforeSelf+amount&&beforeParty==afterParty+amount :
            beforeSelf==afterSelf+amount&&afterParty==beforeParty+amount,"unsupported transfer");
    }
    function deposit(address t,uint128 amount) external onlyTreasury asset(t) whenNotPaused nonReentrant {
        if(t==base)_inventory(uint256(ledger[t].reserves)+amount,false);
        _move(t,treasury,amount,true);ledger[t].reserves+=amount;_record(t);
    }
    function earmark(address t,uint128 committed,uint128 hedge) external onlyTreasury asset(t) whenNotPaused nonReentrant {
        Ledger storage l=ledger[t];
        require(uint256(committed)+hedge<=l.reserves,"locked");
        require(t==usd||hedge==0,"USDC collateral only");
        l.committed=committed;l.hedge=hedge;_record(t);
    }
    function withdraw(address t,uint128 amount,bool fees) external onlyTreasury asset(t) whenNotPaused nonReentrant {
        if(fees)ledger[t].fees-=amount;
        else {require(amount<=available(t),"committed");ledger[t].reserves-=amount;if(t==base)_inventory(ledger[t].reserves,true);}
        _move(t,treasury,amount,false);_record(t);
    }
}
