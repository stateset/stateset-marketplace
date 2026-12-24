// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/Escrow.sol";
import "../src/Marketplace.sol";
import "../src/Reputation.sol";

contract MarketplaceTest is Test {
    StateSetEscrow escrow;
    StateSetMarketplace marketplace;
    StateSetReputation reputation;

    address deployer = address(this);
    address seller = address(0x1);
    address buyer = address(0x2);
    address sellerAgent = address(0x3);
    address buyerAgent = address(0x4);
    address attacker = address(0x5);
    address arbiter2 = address(0x6);

    bytes32 listingId = keccak256("listing-001");
    bytes32 orderId = keccak256("order-001");
    bytes32 vesHash = keccak256("ves-event-001");

    function setUp() public {
        escrow = new StateSetEscrow();
        marketplace = new StateSetMarketplace(address(escrow));
        reputation = new StateSetReputation(address(marketplace));

        vm.deal(buyer, 100 ether);
        vm.deal(seller, 1 ether);
        vm.deal(attacker, 10 ether);
    }

    function _createListing() internal {
        vm.prank(seller);
        marketplace.createListing(listingId, 1 ether, keccak256("metadata"), vesHash);
    }

    function _createListingAndPurchase() internal {
        _createListing();
        vm.prank(buyer);
        marketplace.purchase{value: 1 ether}(orderId, listingId, keccak256("ves-purchase"));
    }

    // ═══════════════════════════════════════════════════════════════════
    // LISTING TESTS
    // ═══════════════════════════════════════════════════════════════════

    function test_createListing() public {
        _createListing();
        IMarketplace.Listing memory l = marketplace.getListing(listingId);
        assertEq(l.seller, seller);
        assertEq(l.price, 1 ether);
        assertEq(uint8(l.status), uint8(IMarketplace.ListingStatus.Active));
    }

    function test_createListing_duplicateReverts() public {
        _createListing();
        vm.prank(seller);
        vm.expectRevert("Listing already exists");
        marketplace.createListing(listingId, 2 ether, keccak256("meta2"), vesHash);
    }

    function test_cancelListing() public {
        _createListing();
        vm.prank(seller);
        marketplace.cancelListing(listingId);
        assertEq(uint8(marketplace.getListing(listingId).status), uint8(IMarketplace.ListingStatus.Cancelled));
    }

    function test_cancelListing_notSeller_reverts() public {
        _createListing();
        vm.prank(buyer);
        vm.expectRevert("Not seller or approved agent");
        marketplace.cancelListing(listingId);
    }

    // ═══════════════════════════════════════════════════════════════════
    // AGENT TESTS
    // ═══════════════════════════════════════════════════════════════════

    function test_agentCanCancelListing() public {
        _createListing();
        vm.prank(seller);
        marketplace.approveAgent(sellerAgent);
        vm.prank(sellerAgent);
        marketplace.cancelListing(listingId);
        assertEq(uint8(marketplace.getListing(listingId).status), uint8(IMarketplace.ListingStatus.Cancelled));
    }

    function test_revokedAgentCannotAct() public {
        _createListing();
        vm.prank(seller);
        marketplace.approveAgent(sellerAgent);
        vm.prank(seller);
        marketplace.revokeAgent(sellerAgent);
        vm.prank(sellerAgent);
        vm.expectRevert("Not seller or approved agent");
        marketplace.cancelListing(listingId);
    }

    // ═══════════════════════════════════════════════════════════════════
    // PURCHASE TESTS
    // ═══════════════════════════════════════════════════════════════════

    function test_purchaseCreatesEscrow() public {
        _createListingAndPurchase();

        IMarketplace.Order memory o = marketplace.getOrder(orderId);
        assertEq(o.buyer, buyer);
        assertEq(o.seller, seller);
        assertEq(o.amount, 1 ether);
        assertEq(uint8(o.status), uint8(IMarketplace.OrderStatus.Funded));
        assertEq(address(escrow).balance, 1 ether);

        // Verify escrow buyer is the actual buyer, not the marketplace
        IEscrow.Escrow memory e = escrow.getEscrow(o.escrowId);
        assertEq(e.buyer, buyer, "Escrow buyer must be actual buyer, not marketplace");
    }

    function test_purchase_duplicateOrderId_reverts() public {
        _createListing();
        vm.prank(buyer);
        marketplace.purchase{value: 1 ether}(orderId, listingId, vesHash);

        // Create another listing to try duplicate orderId
        bytes32 listingId2 = keccak256("listing-002");
        vm.prank(seller);
        marketplace.createListing(listingId2, 0.5 ether, keccak256("meta2"), vesHash);

        vm.prank(buyer);
        vm.expectRevert("Order already exists");
        marketplace.purchase{value: 0.5 ether}(orderId, listingId2, vesHash);
    }

    function test_purchase_overpaymentRefunded() public {
        _createListing();
        uint256 buyerBalBefore = buyer.balance;

        vm.prank(buyer);
        marketplace.purchase{value: 2 ether}(orderId, listingId, vesHash);

        // Escrow should hold exactly listing price (1 ETH)
        assertEq(address(escrow).balance, 1 ether);
        // Buyer should have been refunded 1 ETH
        assertEq(buyer.balance, buyerBalBefore - 1 ether);
    }

    function test_purchase_insufficientPayment_reverts() public {
        _createListing();
        vm.prank(buyer);
        vm.expectRevert("Insufficient payment");
        marketplace.purchase{value: 0.5 ether}(orderId, listingId, vesHash);
    }

    // ═══════════════════════════════════════════════════════════════════
    // ORDER LIFECYCLE TESTS
    // ═══════════════════════════════════════════════════════════════════

    function test_fullLifecycle() public {
        _createListingAndPurchase();

        // Ship (seller)
        vm.prank(seller);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Shipped, keccak256("ves-shipped"));

        // Deliver (buyer)
        vm.prank(buyer);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Delivered, keccak256("ves-delivered"));

        // Complete (buyer) — releases escrow
        uint256 sellerBalBefore = seller.balance;
        vm.prank(buyer);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Completed, keccak256("ves-completed"));
        assertEq(seller.balance, sellerBalBefore + 1 ether);

        // Review
        vm.prank(buyer);
        reputation.submitReview(orderId, seller, 5, keccak256("great"), keccak256("stark-proof"));
        IReputation.ReputationScore memory rep = reputation.getReputation(seller);
        assertEq(rep.totalReviews, 1);
        assertEq(rep.verifiedReviews, 0);
    }

    // ═══════════════════════════════════════════════════════════════════
    // ROLE ENFORCEMENT TESTS (formerly vulnerabilities)
    // ═══════════════════════════════════════════════════════════════════

    function test_sellerCannotConfirmDelivery() public {
        _createListingAndPurchase();
        vm.prank(seller);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Shipped, vesHash);

        // Seller tries to confirm delivery — should fail
        vm.prank(seller);
        vm.expectRevert("Only buyer can confirm delivery");
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Delivered, vesHash);
    }

    function test_sellerCannotComplete() public {
        _createListingAndPurchase();
        vm.prank(seller);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Shipped, vesHash);
        vm.prank(buyer);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Delivered, vesHash);

        // Seller tries to complete — should fail
        vm.prank(seller);
        vm.expectRevert("Only buyer can complete order");
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Completed, vesHash);
    }

    function test_buyerCannotShip() public {
        _createListingAndPurchase();
        vm.prank(buyer);
        vm.expectRevert("Only seller can mark shipped");
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Shipped, vesHash);
    }

    // ═══════════════════════════════════════════════════════════════════
    // DISPUTE + ACCESS CONTROL TESTS
    // ═══════════════════════════════════════════════════════════════════

    function test_resolveDispute_onlyArbiter() public {
        _createListingAndPurchase();
        vm.prank(buyer);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Disputed, vesHash);

        // Attacker tries to resolve — must fail
        vm.prank(attacker);
        vm.expectRevert("Not authorized arbiter");
        marketplace.resolveDispute(orderId, true);
    }

    function test_resolveDispute_arbiterCanResolve() public {
        _createListingAndPurchase();
        vm.prank(buyer);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Disputed, vesHash);

        // Add arbiter
        marketplace.addArbiter(arbiter2);
        vm.prank(arbiter2);
        marketplace.resolveDispute(orderId, true);

        assertEq(uint8(marketplace.getOrder(orderId).status), uint8(IMarketplace.OrderStatus.Refunded));
    }

    function test_disputeAndRefund_fundsReturnToBuyer() public {
        _createListingAndPurchase();
        uint256 buyerBalBefore = buyer.balance;

        vm.prank(buyer);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Disputed, vesHash);

        // Owner (deployer) resolves in buyer's favor
        marketplace.resolveDispute(orderId, true);

        assertEq(buyer.balance, buyerBalBefore + 1 ether, "Refund must go to actual buyer");
    }

    function test_disputeAndRelease_sellerFavored() public {
        _createListingAndPurchase();

        // Ship first so escrow has conditions met for release
        vm.prank(seller);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Shipped, vesHash);
        vm.prank(buyer);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Delivered, vesHash);

        // Dispute after delivery
        vm.prank(seller);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Disputed, vesHash);

        // Resolve in seller's favor — escrow conditions are met, so release works
        uint256 sellerBalBefore = seller.balance;
        marketplace.resolveDispute(orderId, false);
        assertEq(seller.balance, sellerBalBefore + 1 ether);
    }

    function test_disputeBeforeDelivery_sellerFavored() public {
        // THE KEY TEST: Dispute during Funded state, arbiter rules for seller.
        // Previously this deadlocked because release() required ConditionsMet.
        // Now uses arbiterRelease() which works from Disputed state.
        _createListingAndPurchase();

        // Buyer disputes immediately (before any shipping)
        vm.prank(buyer);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Disputed, vesHash);

        // Arbiter rules in seller's favor — must NOT revert
        uint256 sellerBalBefore = seller.balance;
        marketplace.resolveDispute(orderId, false);
        assertEq(seller.balance, sellerBalBefore + 1 ether);
        assertEq(uint8(marketplace.getOrder(orderId).status), uint8(IMarketplace.OrderStatus.Completed));
    }

    function test_disputeViaMarketplace_works() public {
        // THE OTHER KEY TEST: Marketplace can call escrow.dispute() via onlyAuthorized.
        // Previously broken because dispute() used inline buyer/seller check instead of onlyAuthorized.
        _createListingAndPurchase();

        // This should NOT revert — marketplace is an authorized caller on the escrow
        vm.prank(buyer);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Disputed, vesHash);

        assertEq(uint8(marketplace.getOrder(orderId).status), uint8(IMarketplace.OrderStatus.Disputed));
    }

    // ═══════════════════════════════════════════════════════════════════
    // ESCROW SECURITY TESTS
    // ═══════════════════════════════════════════════════════════════════

    function test_escrow_releaseRequiresConditionsMet() public {
        _createListingAndPurchase();
        bytes32 escrowId = marketplace.getOrder(orderId).escrowId;

        // Try to release before conditions met — must fail
        vm.expectRevert("All conditions must be met before release");
        escrow.release(escrowId);
    }

    function test_escrow_refundRequiresDisputeOrExpiry() public {
        _createListingAndPurchase();
        bytes32 escrowId = marketplace.getOrder(orderId).escrowId;

        // Try to refund without dispute — must fail
        vm.expectRevert("Cannot refund: not disputed or expired");
        escrow.refund(escrowId);
    }

    function test_escrow_expiryRefund() public {
        _createListingAndPurchase();
        bytes32 escrowId = marketplace.getOrder(orderId).escrowId;
        uint256 buyerBalBefore = buyer.balance;

        // Fast forward past expiry (30 days)
        vm.warp(block.timestamp + 31 days);

        // Anyone can trigger refund of expired escrow
        vm.prank(attacker);
        escrow.refund(escrowId);
        assertEq(buyer.balance, buyerBalBefore + 1 ether);
    }

    // ═══════════════════════════════════════════════════════════════════
    // REPUTATION TESTS
    // ═══════════════════════════════════════════════════════════════════

    function testFuzz_reviewAttachmentCannotGrantVerification(bytes32 attachment) public {
        _createListingAndPurchase();
        _completeOrder();
        assertTrue(reputation.isVerifiedPurchase(orderId, buyer));

        vm.expectEmit(true, true, true, true, address(reputation));
        emit IReputation.ReviewSubmitted(orderId, buyer, seller, 4, false);
        vm.prank(buyer);
        reputation.submitReview(orderId, seller, 4, keccak256("review"), attachment);

        IReputation.Review memory review = reputation.getReview(orderId);
        assertEq(review.purchaseProofHash, attachment);
        assertFalse(review.verified);
        IReputation.ReputationScore memory score = reputation.getReputation(seller);
        assertEq(score.totalReviews, 1);
        assertEq(score.totalRating, 4);
        assertEq(score.verifiedReviews, 0);
        assertEq(score.verifiedRating, 0);
        (uint256 average, uint256 count) = reputation.getVerifiedAverageRating(seller);
        assertEq(average, 0);
        assertEq(count, 0);
    }

    function test_reputation_onlyBuyerCanReview() public {
        _createListingAndPurchase();
        _completeOrder();

        vm.prank(attacker);
        vm.expectRevert("Only buyer can review");
        reputation.submitReview(orderId, seller, 5, keccak256("fake"), bytes32(0));
    }

    function test_reputation_requiresCompletedOrder() public {
        _createListingAndPurchase();
        // Don't complete — try to review while funded
        vm.prank(buyer);
        vm.expectRevert("Order not completed");
        reputation.submitReview(orderId, seller, 5, keccak256("text"), bytes32(0));
    }

    function test_reputation_noDuplicateReviews() public {
        _createListingAndPurchase();
        _completeOrder();

        vm.prank(buyer);
        reputation.submitReview(orderId, seller, 5, keccak256("first"), bytes32(0));

        vm.prank(buyer);
        vm.expectRevert("Review already exists for order");
        reputation.submitReview(orderId, seller, 4, keccak256("second"), bytes32(0));
    }

    function test_reputation_invalidRating() public {
        _createListingAndPurchase();
        _completeOrder();

        vm.prank(buyer);
        vm.expectRevert("Rating must be 1-5");
        reputation.submitReview(orderId, seller, 0, keccak256("text"), bytes32(0));

        vm.prank(buyer);
        vm.expectRevert("Rating must be 1-5");
        reputation.submitReview(orderId, seller, 6, keccak256("text"), bytes32(0));
    }

    // ═══════════════════════════════════════════════════════════════════
    // FUZZ TESTS
    // ═══════════════════════════════════════════════════════════════════

    function testFuzz_purchase_overpayment(uint256 extra) public {
        extra = bound(extra, 0, 10 ether);
        _createListing();

        uint256 payment = 1 ether + extra;
        vm.deal(buyer, payment);
        uint256 balBefore = buyer.balance;

        vm.prank(buyer);
        marketplace.purchase{value: payment}(orderId, listingId, vesHash);

        assertEq(address(escrow).balance, 1 ether, "Escrow should hold exact price");
        assertEq(buyer.balance, balBefore - 1 ether, "Buyer should only pay listing price");
    }

    function testFuzz_rating(uint8 rating) public {
        if (rating < 1 || rating > 5) {
            // Should revert
            _createListingAndPurchase();
            _completeOrder();
            vm.prank(buyer);
            vm.expectRevert("Rating must be 1-5");
            reputation.submitReview(orderId, seller, rating, keccak256("text"), bytes32(0));
        }
    }

    // ─── Helpers ────────────────────────────────────────────────────────

    function _completeOrder() internal {
        vm.prank(seller);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Shipped, vesHash);
        vm.prank(buyer);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Delivered, vesHash);
        vm.prank(buyer);
        marketplace.updateOrderStatus(orderId, IMarketplace.OrderStatus.Completed, vesHash);
    }
}
