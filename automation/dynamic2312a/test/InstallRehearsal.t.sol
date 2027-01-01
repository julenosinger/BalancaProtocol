// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

// Disposable EVM only. No network, signing, balance overrides, approval
// or broadcast. Fixed mock identities are never release arguments.
import {LocalAsset,Reference} from "./Fixture.sol";
import {SignedMainnetPropAMM} from "../src/SignedMainnetPropAMM.sol";

interface InstallVM {
    function getNonce(address) external view returns (uint64);
    function chainId(uint256) external;
    function etch(address,bytes calldata) external;
    function prank(address) external;
    function expectRevert(bytes calldata) external;
}

contract InstallRehearsalTest {
    InstallVM constant vm=InstallVM(address(uint160(uint256(keccak256("hevm cheat code")))));
    event log_named_bytes32(string key,bytes32 value);
    event log_named_address(string key,address value);
    event log_named_uint(string key,uint256 value);

    function testUnsignedEmptyMarketInstallation() public {
        require(block.chainid==31337,"local only");
        vm.chainId(99901);
        address[8] memory r;
        r[0]=0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
        r[1]=0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65;
        for(uint256 i=2;i<8;++i) r[i]=address(uint160(1000+i));
        address legacy=0xC80648b76312C2F0D8867811e0a4488F6CA001F6;
        require(legacy.code.length==0&&r[0].code.length==0&&r[1].code.length==0,"not empty");
        vm.etch(legacy,address(new Reference()).code);
        vm.etch(r[0],address(new LocalAsset(18)).code);
        vm.etch(r[1],address(new LocalAsset(6)).code);
        address[] memory excluded=new address[](1);
        excluded[0]=address(80);
        bytes32 policy=keccak256("PUBLIC FIXTURE ONLY");
        bytes memory args=abi.encode(r,excluded,policy,uint16(2000),uint16(1),uint16(15),address(2001));
        bytes memory creation=type(SignedMainnetPropAMM).creationCode;
        bytes memory init=bytes.concat(creation,args);
        require(args.length==512&&init.length<=49152,"initcode");
        uint64 nonce=vm.getNonce(address(this));
        require(nonce>0&&nonce<128,"test nonce");
        address predicted=address(uint160(uint256(keccak256(abi.encodePacked(hex"d694",address(this),uint8(nonce))))));
        require(predicted.code.length==0,"occupied");
        SignedMainnetPropAMM m=new SignedMainnetPropAMM(r,excluded,policy,2000,1,15,address(2001));
        require(address(m)==predicted&&address(m).code.length>0&&address(m).code.length<=24576,"creation");
        require(vm.getNonce(address(this))==nonce+1,"nonce");
        require(m.market()==keccak256(abi.encode(uint256(99901),predicted,r,excluded)),"identity");
        require(m.guardian()==r[2]&&m.hedge()==r[3]&&m.mandate()==policy,"mandate");
        require(m.maxAge()==15&&m.minimumMarginBps()==2000&&m.minimumCostBps()==1,"policy");
        require(address(m.base())==r[0]&&address(m.usd())==r[1],"pair");
        for(uint256 i;i<4;++i)require(m.observers(i)==r[i+4],"observer");
        require(m.paused()&&m.revision()==0&&m.capitalRevision()==0,"initial");
        bytes32 runtimeHash=sha256(address(m).code);
        vm.expectRevert("guardian");
        m.halt(false);
        vm.prank(r[2]);
        m.halt(false);
        require(!m.tradingEnabled()&&m.settlementExecutor()==address(2001),"only liquidity");
        require(!m.paused()&&m.revision()==1&&m.capitalRevision()==0,"release");
        vm.prank(r[2]);
        m.halt(true);
        require(m.paused()&&m.revision()==2&&m.capitalRevision()==0,"containment");
        require(m.totalSupply()==0&&m.x()==0&&m.y()==0&&m.lastSource()==0,"reserves");
        require(address(m).balance==0&&sha256(address(m).code)==runtimeHash,"state only");
        emit log_named_uint("FIXTURE_PAUSED_AT_CREATION",1);
        emit log_named_address("FIXTURE_SENDER",address(this));
        emit log_named_uint("FIXTURE_NONCE",nonce);
        emit log_named_address("FIXTURE_RESULT",predicted);
        emit log_named_bytes32("FIXTURE_MARKET",m.market());
        emit log_named_bytes32("FIXTURE_BUILD",sha256(creation));
        emit log_named_bytes32("FIXTURE_INIT",sha256(init));
        emit log_named_bytes32("FIXTURE_RUNTIME",runtimeHash);
        emit log_named_uint("FIXTURE_RUNTIME_LENGTH",address(m).code.length);
    }
}
