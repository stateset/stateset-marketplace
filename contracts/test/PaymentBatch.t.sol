// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/PaymentBatch.sol";

contract MockERC20 {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        require(balanceOf[from] >= amount, "Insufficient balance");
        require(allowance[from][msg.sender] >= amount, "Insufficient allowance");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        allowance[from][msg.sender] -= amount;
        return true;
    }
}

contract PaymentBatchTest is Test {
    SetPaymentBatch batch;
    MockERC20 usdc;

    address sequencer = address(0x10);
    address owner = address(this);
    address payer1 = address(0x1);
    address payer2 = address(0x2);
    address payee1 = address(0x3);
    address payee2 = address(0x4);
    address attacker = address(0x5);

    function setUp() public {
        batch = new SetPaymentBatch(sequencer);
        usdc = new MockERC20();

        // Configure USDC asset
        batch.configureAsset(
            address(usdc),
            true,
            1e4,        // min: 0.01 USDC
            1e12,       // max: 1M USDC
            1e14         // daily: 100M USDC
        );

        // Fund payers
        usdc.mint(payer1, 100e6); // 100 USDC
        usdc.mint(payer2, 100e6);
        vm.prank(payer1);
        usdc.approve(address(batch), type(uint256).max);
        vm.prank(payer2);
        usdc.approve(address(batch), type(uint256).max);

        // Fund contract for native ETH payments
        vm.deal(address(batch), 10 ether);
    }

    // ─── Basic Settlement ───────────────────────────────────────────

    function test_settleBatch_singlePayment() public {
        SetPaymentBatch.PaymentIntent[] memory payments = new SetPaymentBatch.PaymentIntent[](1);
        payments[0] = SetPaymentBatch.PaymentIntent({
            intentId: keccak256("intent-1"),
            payer: payer1,
            payee: payee1,
            amount: 50e6,
            asset: address(usdc),
            validUntil: uint64(block.timestamp + 1 hours),
            nonce: 1
        });

        vm.prank(sequencer);
        batch.settleBatch(keccak256("batch-1"), keccak256("root-1"), 1, 1, payments);

        // Verify settlement
        assertTrue(batch.isIntentSettled(keccak256("intent-1")));
        assertTrue(batch.isNonceUsed(payer1, 1));
        assertEq(usdc.balanceOf(payee1), 50e6);
        assertEq(usdc.balanceOf(payer1), 50e6); // 100 - 50

        // Verify batch record
        SetPaymentBatch.Batch memory b = batch.getBatch(keccak256("batch-1"));
        assertTrue(b.settled);
        assertEq(b.paymentCount, 1);
        assertEq(b.totalAmount, 50e6);
    }

    function test_settleBatch_multiplePayments() public {
        SetPaymentBatch.PaymentIntent[] memory payments = new SetPaymentBatch.PaymentIntent[](2);
        payments[0] = SetPaymentBatch.PaymentIntent({
            intentId: keccak256("intent-1"),
            payer: payer1, payee: payee1,
            amount: 25e6, asset: address(usdc),
            validUntil: uint64(block.timestamp + 1 hours), nonce: 1
        });
        payments[1] = SetPaymentBatch.PaymentIntent({
            intentId: keccak256("intent-2"),
            payer: payer2, payee: payee2,
            amount: 30e6, asset: address(usdc),
            validUntil: uint64(block.timestamp + 1 hours), nonce: 1
        });

        vm.prank(sequencer);
        batch.settleBatch(keccak256("batch-1"), keccak256("root-1"), 1, 2, payments);

        assertEq(usdc.balanceOf(payee1), 25e6);
        assertEq(usdc.balanceOf(payee2), 30e6);
        assertEq(batch.totalBatches(), 1);
        assertEq(batch.totalSettled(), 2);
    }

    // ─── Access Control ─────────────────────────────────────────────

    function test_onlySequencerCanSettle() public {
        SetPaymentBatch.PaymentIntent[] memory payments = new SetPaymentBatch.PaymentIntent[](1);
        payments[0] = _makeIntent(keccak256("i1"), payer1, payee1, 10e6, 1);

        vm.prank(attacker);
        vm.expectRevert("Not sequencer");
        batch.settleBatch(keccak256("b1"), keccak256("r1"), 1, 1, payments);
    }

    function test_onlyOwnerCanConfigureAsset() public {
        vm.prank(attacker);
        vm.expectRevert("Not owner");
        batch.configureAsset(address(0x99), true, 1, 1e12, 1e14);
    }

    // ─── Replay Protection ──────────────────────────────────────────

    function test_duplicateIntentReverts() public {
        SetPaymentBatch.PaymentIntent[] memory payments = new SetPaymentBatch.PaymentIntent[](1);
        payments[0] = _makeIntent(keccak256("i1"), payer1, payee1, 10e6, 1);

        vm.prank(sequencer);
        batch.settleBatch(keccak256("b1"), keccak256("r1"), 1, 1, payments);

        // Same intent in a second batch
        vm.prank(sequencer);
        vm.expectRevert("Intent already settled");
        batch.settleBatch(keccak256("b2"), keccak256("r2"), 2, 2, payments);
    }

    function test_duplicateNonceReverts() public {
        SetPaymentBatch.PaymentIntent[] memory p1 = new SetPaymentBatch.PaymentIntent[](1);
        p1[0] = _makeIntent(keccak256("i1"), payer1, payee1, 10e6, 42);

        vm.prank(sequencer);
        batch.settleBatch(keccak256("b1"), keccak256("r1"), 1, 1, p1);

        // Different intent ID but same payer+nonce
        SetPaymentBatch.PaymentIntent[] memory p2 = new SetPaymentBatch.PaymentIntent[](1);
        p2[0] = _makeIntent(keccak256("i2"), payer1, payee2, 5e6, 42);

        vm.prank(sequencer);
        vm.expectRevert("Nonce already used");
        batch.settleBatch(keccak256("b2"), keccak256("r2"), 2, 2, p2);
    }

    function test_duplicateBatchReverts() public {
        SetPaymentBatch.PaymentIntent[] memory payments = new SetPaymentBatch.PaymentIntent[](1);
        payments[0] = _makeIntent(keccak256("i1"), payer1, payee1, 10e6, 1);

        vm.prank(sequencer);
        batch.settleBatch(keccak256("b1"), keccak256("r1"), 1, 1, payments);

        SetPaymentBatch.PaymentIntent[] memory p2 = new SetPaymentBatch.PaymentIntent[](1);
        p2[0] = _makeIntent(keccak256("i2"), payer1, payee1, 10e6, 2);

        vm.prank(sequencer);
        vm.expectRevert("Batch already settled");
        batch.settleBatch(keccak256("b1"), keccak256("r1"), 2, 2, p2);
    }

    // ─── Expiry ─────────────────────────────────────────────────────

    function test_expiredPaymentReverts() public {
        SetPaymentBatch.PaymentIntent[] memory payments = new SetPaymentBatch.PaymentIntent[](1);
        payments[0] = SetPaymentBatch.PaymentIntent({
            intentId: keccak256("i1"),
            payer: payer1, payee: payee1,
            amount: 10e6, asset: address(usdc),
            validUntil: uint64(block.timestamp - 1), // already expired
            nonce: 1
        });

        vm.prank(sequencer);
        vm.expectRevert("Payment expired");
        batch.settleBatch(keccak256("b1"), keccak256("r1"), 1, 1, payments);
    }

    // ─── Asset Limits ───────────────────────────────────────────────

    function test_unconfiguredAssetReverts() public {
        MockERC20 unknownToken = new MockERC20();
        unknownToken.mint(payer1, 100e6);
        vm.prank(payer1);
        unknownToken.approve(address(batch), type(uint256).max);

        SetPaymentBatch.PaymentIntent[] memory payments = new SetPaymentBatch.PaymentIntent[](1);
        payments[0] = _makeIntent(keccak256("i1"), payer1, payee1, 10e6, 1);
        payments[0].asset = address(unknownToken);

        vm.prank(sequencer);
        vm.expectRevert("Asset not configured or disabled");
        batch.settleBatch(keccak256("b1"), keccak256("r1"), 1, 1, payments);
    }

    function test_belowMinimumReverts() public {
        SetPaymentBatch.PaymentIntent[] memory payments = new SetPaymentBatch.PaymentIntent[](1);
        payments[0] = _makeIntent(keccak256("i1"), payer1, payee1, 100, 1); // 0.0001 USDC, below 0.01 min

        vm.prank(sequencer);
        vm.expectRevert("Below minimum");
        batch.settleBatch(keccak256("b1"), keccak256("r1"), 1, 1, payments);
    }

    // ─── Merkle Verification ────────────────────────────────────────

    function test_merkleVerification() public {
        // Create a simple 2-leaf tree
        bytes32 leaf0 = keccak256("intent-0");
        bytes32 leaf1 = keccak256("intent-1");
        bytes32 root = keccak256(abi.encodePacked(leaf0, leaf1));

        // Settle with this root
        SetPaymentBatch.PaymentIntent[] memory payments = new SetPaymentBatch.PaymentIntent[](1);
        payments[0] = _makeIntent(keccak256("i1"), payer1, payee1, 10e6, 1);

        vm.prank(sequencer);
        batch.settleBatch(keccak256("b1"), root, 1, 1, payments);

        // Verify leaf0 with proof [leaf1]
        bytes32[] memory proof = new bytes32[](1);
        proof[0] = leaf1;
        assertTrue(batch.verifyPaymentInclusion(keccak256("b1"), leaf0, proof, 0));

        // Verify leaf1 with proof [leaf0]
        proof[0] = leaf0;
        assertTrue(batch.verifyPaymentInclusion(keccak256("b1"), leaf1, proof, 1));

        // Bogus leaf fails
        assertFalse(batch.verifyPaymentInclusion(keccak256("b1"), keccak256("bogus"), proof, 0));
    }

    // ─── Native ETH ────────────────────────────────────────────────

    function test_nativeETHPayment() public {
        uint256 payeeBal = payee1.balance;

        SetPaymentBatch.PaymentIntent[] memory payments = new SetPaymentBatch.PaymentIntent[](1);
        payments[0] = SetPaymentBatch.PaymentIntent({
            intentId: keccak256("i1"),
            payer: payer1, payee: payee1,
            amount: 1 ether, asset: address(0),
            validUntil: uint64(block.timestamp + 1 hours), nonce: 1
        });

        vm.prank(sequencer);
        batch.settleBatch(keccak256("b1"), keccak256("r1"), 1, 1, payments);

        assertEq(payee1.balance, payeeBal + 1 ether);
    }

    // ─── Helper ────────────────────────────────────────────────────

    function _makeIntent(bytes32 id, address payer, address payee, uint256 amount, uint256 nonce)
        internal view returns (SetPaymentBatch.PaymentIntent memory)
    {
        return SetPaymentBatch.PaymentIntent({
            intentId: id,
            payer: payer,
            payee: payee,
            amount: amount,
            asset: address(usdc),
            validUntil: uint64(block.timestamp + 1 hours),
            nonce: nonce
        });
    }
}
