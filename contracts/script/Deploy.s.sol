// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import "../src/Escrow.sol";
import "../src/Marketplace.sol";
import "../src/Reputation.sol";

contract DeployMarketplace is Script {
    function run() external {
        uint256 deployerKey = vm.envUint("PRIVATE_KEY");
        vm.startBroadcast(deployerKey);

        StateSetEscrow escrow = new StateSetEscrow();
        console.log("StateSetEscrow:", address(escrow));

        StateSetMarketplace marketplace = new StateSetMarketplace(address(escrow));
        console.log("StateSetMarketplace:", address(marketplace));

        StateSetReputation reputation = new StateSetReputation(address(marketplace));
        console.log("StateSetReputation:", address(reputation));

        // Verify wiring
        require(address(marketplace.escrow()) == address(escrow), "Escrow wiring failed");
        require(address(reputation.marketplace()) == address(marketplace), "Reputation wiring failed");
        require(marketplace.owner() == vm.addr(deployerKey), "Owner mismatch");

        console.log("All contracts deployed and verified");

        vm.stopBroadcast();
    }
}
