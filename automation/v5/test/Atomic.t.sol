// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AtomicAMM} from "../src/AtomicAMM.sol";
import {AtomicCore, IHedgeRisk} from "../src/generated/AtomicCore.sol";
import {AtomicMandate} from "../src/AtomicMandate.sol";
import {PositionCore, IReserve} from "../src/generated/PositionCore.sol";
import {AtomicProofs as P} from "../src/AtomicProofs.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

interface Vm {
    function sign(uint256 key, bytes32 digest) external returns (uint8, bytes32, bytes32);
    function addr(uint256 key) external returns (address);
    function chainId(uint256) external;
    function warp(uint256) external;
    function prank(address) external;
    function etch(address, bytes calldata) external;
    function getCode(string calldata) external returns (bytes memory);
    function expectRevert() external;
    function expectRevert(bytes calldata) external;
}

contract ArbFixture {
    bytes32 public parent;

    function change(bytes32 h) external {
        parent = h;
    }

    function arbBlockHash(uint256 n) external view returns (bytes32) {
        require(n == 40);
        return parent;
    }

    function arbChainID() external view returns (uint256) {
        return block.chainid;
    }

    function arbBlockNumber() external pure returns (uint256) {
        return 41;
    }
}

contract Token is ERC20 {
    uint8 immutable precision;
    bool public reject;

    constructor(uint8 d) ERC20("Fixture", "FX") {
        precision = d;
    }

    function decimals() public view override returns (uint8) {
        return precision;
    }

    function mint(address a, uint256 n) external {
        _mint(a, n);
    }

    function blockOutput() external {
        reject = true;
    }

    function transfer(address a, uint256 n) public override returns (bool) {
        require(!reject, "token stopped");
        return super.transfer(a, n);
    }
}

abstract contract AtomicBase {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    AtomicAMM v;
    AtomicMandate h;
    P proof;
    Token base;
    Token usd;
    address constant trader = address(0xAFEE);
    address constant guardian = address(0xBEAD);
    bytes32 constant parent = keccak256("canonical");
    uint128 constant Q = 5e14;
    uint128 constant margin = 10e6;
    P.Order o;
    P.Pair p;
    P.Prices m;
    bytes[4] sig;
    bytes32 constant TYPE = keccak256("Evidence(bytes32 role,bytes32 scope,bytes32 payload,bytes32 predecessor)");

    function deploy(string memory name, bytes memory args) private returns (address a) {
        bytes memory code = abi.encodePacked(vm.getCode(name), args);
        assembly { a := create(0, add(code, 32), mload(code)) }
        require(a != address(0));
    }

    function setUp() public virtual {
        vm.chainId(99801);
        vm.warp(1000000);
        vm.etch(address(100), type(ArbFixture).runtimeCode);
        ArbFixture(address(100)).change(parent);
        base = new Token(18);
        usd = new Token(6);
        v = AtomicAMM(
            deploy(
                "AtomicAMM.sol:AtomicAMM",
                abi.encode(
                    address(base),
                    address(usd),
                    address(this),
                    guardian,
                    vm.addr(3),
                    vm.addr(4),
                    uint128(1e18),
                    uint128(1e17)
                )
            )
        );
        proof = v.proofs();
        h = AtomicMandate(
            deploy("AtomicMandate.sol:AtomicMandate", abi.encode(IReserve(address(v)), address(0xDEDA), vm.addr(2)))
        );
        v.setGuardians(guardian, address(0x711));
        v.setLimits(0, 2e18, 2e18, 2e18, 1e17);
        h.setRisk(1e18, 5e15, margin, 1e17);
        v.bindMandate(IHedgeRisk(address(h)));
        h.rotateObserver(vm.addr(2), vm.addr(1));
        h.configure(address(0), 0, 0);
        v.resume();
        for (uint256 i; i < 2; ++i) {
            Token t = i == 0 ? base : usd;
            t.mint(address(this), 1e25);
            t.mint(trader, 1e25);
            t.approve(address(v), type(uint256).max);
            vm.prank(trader);
            t.approve(address(v), type(uint256).max);
        }
        v.deposit(address(base), 4e15);
        v.deposit(address(usd), 5e6);
        prepare(true, Q);
    }

    function prepare(bool buy, uint128 size) internal {
        vm.warp(block.timestamp + 5);
        uint64 t = uint64(block.timestamp);
        uint256 n = h.sequence() + 1;
        o = P.Order(
            trader, buy, size, buy ? uint128(100e6) : size, 1, t + 30, v.nonces(trader), v.revision(), n, 40, parent
        );
        p.info =
            PositionCore.Observation(h.account(), h.marketId(), n, 0, margin + 1, t - 2, keccak256(abi.encode(n, "A")));
        p.read = PositionCore.Observation(h.account(), h.marketId(), n, 0, margin, t - 1, keccak256(abi.encode(n, "B")));
        p.firstHeight = uint64(10 + n * 2);
        p.nextHeight = p.firstHeight + 1;
        p.firstBlock = keccak256(abi.encode(n, "1"));
        p.nextBlock = keccak256(abi.encode(n, "2"));
        p.sourceChain = 998;
        p.asset = 135;
        m = P.Prices(
            AtomicCore.Market(65e6, 65e6, 1e18, t, 1, 1, 1, -1),
            65e6,
            t - 1,
            keccak256(abi.encode(n, "book")),
            p.nextBlock
        );
    }

    function digest(string memory role, bytes32 c, bytes32 data, bytes32 prior) internal view returns (bytes32) {
        bytes32 domain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("Balanca.Atomic"),
                keccak256("5"),
                block.chainid,
                address(proof)
            )
        );
        return keccak256(
            abi.encodePacked(hex"1901", domain, keccak256(abi.encode(TYPE, keccak256(bytes(role)), c, data, prior)))
        );
    }

    function sign(uint256 key, bytes32 d) internal returns (bytes memory) {
        (uint8 parity, bytes32 r, bytes32 s) = vm.sign(key, d);
        return abi.encodePacked(r, s, parity);
    }

    function seal() internal {
        (bytes32 c, bytes32 x, bytes32 y) = proof.positionScope(o, p);
        bytes32 a = digest("Witness.Info", c, x, 0);
        bytes32 b = digest("Reconciler.L1Read", c, y, a);
        sig[0] = sign(1, a);
        sig[1] = sign(2, b);
        bytes32 bundle = keccak256(abi.encode(c, a, b));
        bytes32 price = keccak256(abi.encode(m));
        sig[2] = sign(3, digest("Reporter.Info", bundle, price, 0));
        sig[3] = sign(4, digest("Verifier.L1Read", bundle, price, 0));
    }

    function execute() internal {
        vm.prank(trader);
        v.swapAtomic(o, p, m, sig);
    }

    function state() internal view returns (bytes32) {
        return keccak256(
            abi.encode(
                v.revision(),
                v.nonces(trader),
                v.consumed(),
                v.referenceTime(),
                v.dailyVolume(),
                base.balanceOf(trader),
                usd.balanceOf(trader),
                h.sequence(),
                h.margin(),
                h.positionAt(),
                h.used(p.info.evidence),
                h.used(p.read.evidence),
                v.available(address(base)),
                v.available(address(usd))
            )
        );
    }

    function reject(string memory reason) internal {
        bytes32 beforeState = state();
        if (bytes(reason).length == 0) vm.expectRevert();
        else vm.expectRevert(bytes(reason));
        execute();
        require(beforeState == state(), "partial commit");
    }

    function solvent() internal view {
        for (uint256 i; i < 2; ++i) {
            (uint256 actual, uint256 tracked) = v.reconcile(i == 0 ? address(base) : address(usd));
            require(actual == tracked, "unbacked");
        }
    }
}

contract AtomicTest is AtomicBase {
    function testBothDirectionsAndReplay() public {
        seal();
        execute();
        require(h.sequence() == 2 && v.consumed() == Q && h.margin() == margin);
        require(v.economicExposure() == 4e15 - Q && v.revision() == o.version + 6);
        reject("version");
        prepare(false, Q);
        seal();
        execute();
        require(v.economicExposure() == 4e15 && v.nonces(trader) == 2 && h.sequence() == 3);
        solvent();
    }

    function testStandalonePair() public {
        o.buy = false;
        o.size = 0;
        o.minOut = 0;
        o.maxIn = 0;
        seal();
        vm.prank(trader);
        v.reconcileAtomic(o, p, sig[0], sig[1]);
        require(h.positionFresh() && v.referenceTime() == 0 && v.nonces(trader) == 1);
        require(h.positionAt() == p.info.observedAt);
        vm.warp(h.positionAt() + 301);
        require(!h.positionFresh());
    }

    function testCannotCallLegacyPaths() public {
        (bool ok,) = address(v)
            .call(
                abi.encodeWithSignature(
                    "swap(bool,uint128,uint128,uint128,uint64,uint256,uint256)", true, Q, 1, 1, o.deadline, o.version, 0
                )
            );
        require(!ok);
        vm.expectRevert("vault only");
        h.recordPair(p.info, p.read);
    }

    function testLastTransferRollback() public {
        seal();
        base.blockOutput();
        reject("token stopped");
    }

    function testNoRecycle() public {
        seal();
        execute();
        bytes32 book = m.book;
        prepare(false, Q);
        m.book = book;
        seal();
        reject("price anchor");
        prepare(true, Q);
        p.firstHeight = 1;
        seal();
        reject("old anchor");
    }

    function testNoMarginOnlyReducing() public {
        p.read.freeMargin = 0;
        o.buy = false;
        seal();
        reject("residual exposure");
        o.buy = true;
        seal();
        execute();
        require(h.marginDeficit() && v.economicExposure() == 35e14);
    }

    function testExposureCap() public {
        o.buy = false;
        o.maxIn = 2e15;
        o.size = 2e15;
        seal();
        reject("residual exposure");
    }

    function testPriceBounds() public {
        m.feed.oracle = 110e6;
        seal();
        reject("divergence");
        m.feed.oracle = 65e6;
        m.price = 70e6;
        seal();
        reject("divergence");
    }

    function testRoleAndPredecessor() public {
        seal();
        sig[1] = sig[0];
        reject("position signature");
        seal();
        sig[3] = sig[2];
        reject("price signature");
    }

    function testTamperedOrderAndFrontRun() public {
        seal();
        vm.prank(address(9));
        vm.expectRevert("trader");
        v.swapAtomic(o, p, m, sig);
        o.minOut = 2;
        reject("position signature");
        seal();
        m.feed.depth++;
        reject("price signature");
    }

    function testNonceRevision() public {
        seal();
        o.nonce++;
        reject("version");
        o.nonce--;
        v.earmark(address(usd), 1, 0);
        reject("version");
    }

    function testSignerRevoked() public {
        seal();
        v.pause();
        v.setSources(vm.addr(10), vm.addr(11));
        v.resume();
        reject("version");
    }

    function testOverlap() public {
        seal();
        v.pause();
        v.setSources(vm.addr(1), vm.addr(4));
        v.resume();
        o.version = v.revision();
        reject("role overlap");
    }

    function testEmergencyStop() public {
        seal();
        vm.prank(guardian);
        v.pause();
        reject("");
    }

    function testAnchorReorg() public {
        seal();
        ArbFixture(address(100)).change(bytes32(uint256(1)));
        reject("fork");
    }

    function testWrongNetwork() public {
        seal();
        vm.chainId(99901);
        reject("HYPE market");
        p.sourceChain = 999;
        p.asset = 159;
        reject("position signature");
    }

    function testStaleMarket() public {
        m.feed.time -= 31;
        seal();
        reject("stale");
    }

    function testExpiredPriceReference() public {
        vm.warp(block.timestamp + 30);
        o.deadline += 30;
        seal();
        reject("stale");
    }

    function testExpiry() public {
        seal();
        vm.warp(block.timestamp + 31);
        reject("deadline");
    }

    function testObservationExpired() public {
        vm.warp(block.timestamp + 301);
        o.deadline += 301;
        seal();
        reject("observation time");
    }

    function testStaleOrDuplicateSource() public {
        p.read.observedAt = p.info.observedAt;
        seal();
        reject("observation time");
        p.read.observedAt++;
        p.nextHeight = p.firstHeight;
        seal();
        reject("source order");
        p.nextHeight++;
        p.read.evidence = p.info.evidence;
        seal();
        reject("spent evidence");
    }

    function testWrongPosition() public {
        p.read.size = 1;
        seal();
        reject("witness mismatch or expired");
    }

    function testLockedReserves() public {
        v.earmark(address(base), 4e15, 0);
        prepare(true, Q);
        seal();
        reject("liquidity");
    }

    function testSlippage() public {
        o.maxIn = 1;
        seal();
        reject("slippage");
        o.maxIn = 100e6;
        o.minOut = Q + 1;
        seal();
        reject("slippage");
    }

    function testDailyVolume() public {
        v.pause();
        h.setRisk(1e18, 1e18, margin, 1e17);
        v.resume();
        v.deposit(address(usd), 20e6);
        prepare(false, 1e17);
        seal();
        execute();
        require(v.dailyVolume() == 1e17);
        prepare(true, Q);
        seal();
        reject("daily limit");
    }

    function testShortCannotReverseWhenUnderMargin() public {
        p.info.size = -38e14;
        p.read.size = -38e14;
        p.read.freeMargin = 0;
        seal();
        reject("residual exposure");
    }

    function testExactOnePercentBoundary() public {
        m.feed.mark = 65_650_000;
        seal();
        execute();
        require(h.positionFresh());
    }

    function testWrongDigest() public {
        P current = proof;
        bytes32 fake = keccak256("other observer domain");
        seal();
        sig[0] = sign(1, fake);
        reject("position signature");
        require(current.vault() == v);
    }

    function testTruncatedSignature() public {
        seal();
        sig[1] = hex"00";
        reject("");
    }

    function testPriceBlockMustMatchReconciler() public {
        m.sourceBlock = keccak256("unrelated");
        seal();
        reject("price anchor");
    }

    function testDepth() public {
        m.feed.depth = Q - 1;
        seal();
        reject("size");
    }

    function testFuzzAccounting(uint64 amount, bool buy) public {
        uint128 size = uint128(1e12 + amount % 999e12);
        prepare(buy, size);
        seal();
        execute();
        solvent();
        require(v.dailyVolume() == size && v.economicExposure() == (buy ? 4e15 - size : 4e15 + size));
    }

    function testFuzzDivergence(uint64 delta) public {
        m.feed.mark += uint128(650001 + uint256(delta));
        seal();
        reject("divergence");
    }

    function testFuzzFinalityDelay(uint16 delta) public {
        seal();
        execute();
        bytes32 saved = state();
        vm.warp(block.timestamp + 300 + (uint256(delta) % 3301));
        require(!h.positionFresh() && state() == saved);
        reject("version");
    }
}

contract Actor {
    AtomicInvariant immutable subject;

    constructor() {
        subject = AtomicInvariant(msg.sender);
    }

    function step(bool buy, uint64 n) external {
        subject.step(buy, n);
    }
}

contract AtomicInvariant is AtomicBase {
    uint256 private ticks;
    address[] private targets;

    function targetContracts() external view returns (address[] memory) {
        return targets;
    }

    function setUp() public override {
        super.setUp();
        targets.push(address(new Actor()));
    }

    function step(bool buy, uint64 n) external {
        require(msg.sender == targets[0]);
        uint128 size = uint128(1e12 + n % 2e13);
        prepare(buy, size);
        seal();
        execute();
        ticks++;
    }

    function invariantAtomicLedger() public view {
        solvent();
        require(h.sequence() == ticks + 1 && v.nonces(trader) == ticks);
        require(v.economicExposure() <= 5e15);
        if (ticks > 0) require(h.positionFresh() && h.margin() == margin);
    }
}
