// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {Participation} from "../src/Participation.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract Asset is ERC20 {
    constructor() ERC20("Fixture", "T") {}

    function mint(address to, uint256 x) external {
        _mint(to, x);
    }

    function burn(address to, uint256 x) external {
        _burn(to, x);
    }
}

contract User {
    function join(Participation p, uint128 a, uint128 b, uint256 minUnits) public {
        p.base().approve(address(p), a);
        p.quote().approve(address(p), b);
        p.join(a, b, minUnits, block.timestamp);
    }

    function exit(Participation p, uint256 n) public {
        p.exit(n, 0, 0, block.timestamp);
    }
}

contract ParticipationTest is User {
    Asset a = new Asset();
    Asset b = new Asset();
    Participation v = new Participation(a, b);
    User stranger = new User();

    function setUp() public {
        a.mint(address(this), 1 ether);
        b.mint(address(this), 70e6);
        join(v, 1 ether, 70e6, 1);
    }

    function testNoClaimOnOtherPositions() public {
        try stranger.exit(v, 1) {
            revert();
        }
            catch {}
        require(v.units(address(this)) == v.supply());
    }

    function testDonationDoesNotBuySharesOrDilute() public {
        a.mint(address(v), 2 ether);
        (uint256 x, uint256 y) = v.previewExit(v.supply());
        require(x == 1 ether && y == 70e6);
        exit(v, v.supply());
        require(a.balanceOf(address(v)) == 2 ether && v.supply() == 0);
    }

    function testNoPartialJoin() public {
        a.mint(address(stranger), 1 ether);
        try stranger.join(v, 1 ether, 70e6, 1) {
            revert();
        }
            catch {}
        require(a.balanceOf(address(stranger)) == 1 ether && v.units(address(stranger)) == 0);
    }

    function testProtection() public {
        try v.exit(v.supply(), 1 ether + 1, 1, block.timestamp) {
            revert();
        }
            catch {}
        try v.exit(v.supply(), 1, 1, block.timestamp - 1) {
            revert();
        }
            catch {}
        b.burn(address(v), 1);
        try v.exit(v.supply() / 2, 1, 1, block.timestamp) {
            revert();
        }
            catch {}
    }

    function testFuzzNoRoundingProfit(uint64 k) public {
        uint128 n = uint128(k % 100000 + 1);
        uint128 x = n * 1e12 + 1;
        uint128 y = n * 70;
        a.mint(address(stranger), x);
        b.mint(address(stranger), y);
        stranger.join(v, x, y, 1);
        uint256 z = v.units(address(stranger));
        require(z > 0);
        stranger.exit(v, z);
        require(a.balanceOf(address(stranger)) <= x && b.balanceOf(address(stranger)) <= y);
        exit(v, v.supply());
        require(a.balanceOf(address(this)) >= 1 ether && b.balanceOf(address(this)) >= 70e6);
    }
}
