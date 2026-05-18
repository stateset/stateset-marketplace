// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./interfaces/IMarketplace.sol";
import "./interfaces/IEscrow.sol";

/// @title StateSet Marketplace — Agent-native commerce with VES event anchoring
/// @notice Every listing, purchase, and status change is tied to a verifiable VES event hash
contract StateSetMarketplace is IMarketplace {
    IEscrow public immutable escrow;
    address public owner;

    mapping(bytes32 => Listing) internal _listings;
    mapping(bytes32 => Order) internal _orders;
    mapping(address => bytes32[]) public sellerListings;
    mapping(address => bytes32[]) public buyerOrders;
    mapping(address => mapping(address => bool)) public approvedAgents;
    mapping(address => bool) public arbiters;

    modifier onlyOwner() {
        require(msg.sender == owner, "Not owner");
        _;
    }

    modifier onlyArbiter() {
        require(arbiters[msg.sender] || msg.sender == owner, "Not authorized arbiter");
        _;
    }

    modifier onlySeller(bytes32 listingId) {
        address seller = _listings[listingId].seller;
        require(
            msg.sender == seller || approvedAgents[seller][msg.sender],
            "Not seller or approved agent"
        );
        _;
    }

    modifier onlyBuyer(bytes32 orderId) {
        address buyer = _orders[orderId].buyer;
        require(
            msg.sender == buyer || approvedAgents[buyer][msg.sender],
            "Not buyer or approved agent"
        );
        _;
    }

    modifier onlyOrderParty(bytes32 orderId) {
        Order storage o = _orders[orderId];
        require(
            msg.sender == o.buyer || msg.sender == o.seller ||
            approvedAgents[o.buyer][msg.sender] ||
            approvedAgents[o.seller][msg.sender],
            "Not order party or approved agent"
        );
        _;
    }

    constructor(address _escrow) {
        escrow = IEscrow(_escrow);
        owner = msg.sender;
        arbiters[msg.sender] = true;
    }

    // ─── Admin ──────────────────────────────────────────────────────────

    function addArbiter(address arbiter) external onlyOwner {
        arbiters[arbiter] = true;
    }

    function removeArbiter(address arbiter) external onlyOwner {
        arbiters[arbiter] = false;
    }

    // ─── Agent Management ───────────────────────────────────────────────

    function approveAgent(address agent) external {
        approvedAgents[msg.sender][agent] = true;
    }

    function revokeAgent(address agent) external {
        approvedAgents[msg.sender][agent] = false;
    }

    // ─── Listings ───────────────────────────────────────────────────────

    function createListing(
        bytes32 id,
        uint256 price,
        bytes32 metadataHash,
        bytes32 vesEventHash
    ) external {
        require(_listings[id].createdAt == 0, "Listing already exists");
        require(price > 0, "Price must be > 0");

        _listings[id] = Listing({
            seller: msg.sender,
            price: price,
            metadataHash: metadataHash,
            vesEventHash: vesEventHash,
            status: ListingStatus.Active,
            createdAt: uint64(block.timestamp)
        });

        sellerListings[msg.sender].push(id);
        emit ListingCreated(id, msg.sender, price, vesEventHash);
    }

    function cancelListing(bytes32 id) external onlySeller(id) {
        require(_listings[id].status == ListingStatus.Active, "Not active");
        _listings[id].status = ListingStatus.Cancelled;
        emit ListingCancelled(id);
    }

    // ─── Purchases ──────────────────────────────────────────────────────

    function purchase(
        bytes32 orderId,
        bytes32 listingId,
        bytes32 vesEventHash
    ) external payable {
        Listing storage listing = _listings[listingId];
        require(listing.status == ListingStatus.Active, "Listing not active");
        require(listing.createdAt > 0, "Listing does not exist");
        require(msg.value >= listing.price, "Insufficient payment");
        require(_orders[orderId].createdAt == 0, "Order already exists");

        // Refund overpayment
        uint256 payment = listing.price;
        if (msg.value > payment) {
            uint256 excess = msg.value - payment;
            (bool refunded,) = payable(msg.sender).call{value: excess}("");
            require(refunded, "Overpayment refund failed");
        }

        // Create escrow with 2 conditions: shipment + delivery confirmation
        // Pass msg.sender as the actual buyer (not address(this))
        bytes32 escrowId = keccak256(abi.encodePacked(orderId, listingId, block.timestamp));
        escrow.createEscrow{value: payment}(
            escrowId,
            orderId,
            msg.sender,        // actual buyer address
            listing.seller,
            address(this),     // marketplace is arbiter
            2,                 // 2 conditions: shipped + delivered
            30 days
        );

        _orders[orderId] = Order({
            listingId: listingId,
            buyer: msg.sender,
            seller: listing.seller,
            amount: payment,
            escrowId: escrowId,
            status: OrderStatus.Funded,
            vesEventHash: vesEventHash,
            createdAt: uint64(block.timestamp)
        });

        listing.status = ListingStatus.Sold;
        buyerOrders[msg.sender].push(orderId);

        emit OrderCreated(orderId, listingId, msg.sender, escrowId);
        emit OrderStatusChanged(orderId, OrderStatus.Funded, vesEventHash);
    }

    // ─── Order Lifecycle ────────────────────────────────────────────────

    function updateOrderStatus(
        bytes32 orderId,
        OrderStatus status,
        bytes32 vesEventHash
    ) external {
        Order storage o = _orders[orderId];
        require(o.createdAt > 0, "Order does not exist");

        if (status == OrderStatus.Shipped) {
            // Only seller (or seller's agent) can mark shipped
            require(o.status == OrderStatus.Funded, "Must be funded to ship");
            require(
                msg.sender == o.seller || approvedAgents[o.seller][msg.sender],
                "Only seller can mark shipped"
            );
            bytes32 shipCondition = keccak256(abi.encodePacked(orderId, "shipped"));
            escrow.fulfillCondition(o.escrowId, shipCondition, vesEventHash);

        } else if (status == OrderStatus.Delivered) {
            // Only buyer (or buyer's agent) can confirm delivery
            require(o.status == OrderStatus.Shipped, "Must be shipped first");
            require(
                msg.sender == o.buyer || approvedAgents[o.buyer][msg.sender],
                "Only buyer can confirm delivery"
            );
            bytes32 deliverCondition = keccak256(abi.encodePacked(orderId, "delivered"));
            escrow.fulfillCondition(o.escrowId, deliverCondition, vesEventHash);

        } else if (status == OrderStatus.Completed) {
            // Only buyer (or buyer's agent) can finalize and release escrow
            require(o.status == OrderStatus.Delivered, "Must be delivered first");
            require(
                msg.sender == o.buyer || approvedAgents[o.buyer][msg.sender],
                "Only buyer can complete order"
            );
            escrow.release(o.escrowId);

        } else if (status == OrderStatus.Disputed) {
            // Either party can dispute
            require(
                msg.sender == o.buyer || msg.sender == o.seller ||
                approvedAgents[o.buyer][msg.sender] ||
                approvedAgents[o.seller][msg.sender],
                "Not order party"
            );
            require(
                o.status == OrderStatus.Funded ||
                o.status == OrderStatus.Shipped ||
                o.status == OrderStatus.Delivered,
                "Cannot dispute in current state"
            );
            escrow.dispute(o.escrowId);

        } else {
            revert("Invalid status transition");
        }

        o.status = status;
        o.vesEventHash = vesEventHash;
        emit OrderStatusChanged(orderId, status, vesEventHash);
    }

    // ─── Dispute Resolution ─────────────────────────────────────────────

    /// @notice Only authorized arbiters can resolve disputes
    function resolveDispute(bytes32 orderId, bool favorBuyer) external onlyArbiter {
        Order storage o = _orders[orderId];
        require(o.status == OrderStatus.Disputed, "Not disputed");

        if (favorBuyer) {
            escrow.refund(o.escrowId);
            o.status = OrderStatus.Refunded;
        } else {
            // Use arbiterRelease to bypass ConditionsMet requirement on disputed escrows
            escrow.arbiterRelease(o.escrowId);
            o.status = OrderStatus.Completed;
        }
        emit OrderStatusChanged(orderId, o.status, bytes32(0));
    }

    // ─── Views ──────────────────────────────────────────────────────────

    function getListing(bytes32 id) external view returns (Listing memory) {
        return _listings[id];
    }

    function getOrder(bytes32 id) external view returns (Order memory) {
        return _orders[id];
    }

    function getSellerListings(address seller) external view returns (bytes32[] memory) {
        return sellerListings[seller];
    }

    function getBuyerOrders(address buyer) external view returns (bytes32[] memory) {
        return buyerOrders[buyer];
    }

    // Allow marketplace to receive ETH (for escrow refund flows via arbiter)
    receive() external payable {}
}
