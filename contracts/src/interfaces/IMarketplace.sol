// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IMarketplace {
    enum ListingStatus { Active, Sold, Cancelled }
    enum OrderStatus { Created, Funded, Shipped, Delivered, Completed, Disputed, Refunded }

    struct Listing {
        address seller;
        uint256 price;
        bytes32 metadataHash;
        bytes32 vesEventHash;
        ListingStatus status;
        uint64 createdAt;
    }

    struct Order {
        bytes32 listingId;
        address buyer;
        address seller;
        uint256 amount;
        bytes32 escrowId;
        OrderStatus status;
        bytes32 vesEventHash;
        uint64 createdAt;
    }

    event ListingCreated(bytes32 indexed id, address indexed seller, uint256 price, bytes32 vesEventHash);
    event ListingCancelled(bytes32 indexed id);
    event OrderCreated(bytes32 indexed orderId, bytes32 indexed listingId, address indexed buyer, bytes32 escrowId);
    event OrderStatusChanged(bytes32 indexed orderId, OrderStatus status, bytes32 vesEventHash);

    function createListing(bytes32 id, uint256 price, bytes32 metadataHash, bytes32 vesEventHash) external;
    function cancelListing(bytes32 id) external;
    function purchase(bytes32 orderId, bytes32 listingId, bytes32 vesEventHash) external payable;
    function updateOrderStatus(bytes32 orderId, OrderStatus status, bytes32 vesEventHash) external;
    function getListing(bytes32 id) external view returns (Listing memory);
    function getOrder(bytes32 id) external view returns (Order memory);
    function getSellerListings(address seller) external view returns (bytes32[] memory);
    function getBuyerOrders(address buyer) external view returns (bytes32[] memory);
    function approveAgent(address agent) external;
    function revokeAgent(address agent) external;
    function resolveDispute(bytes32 orderId, bool favorBuyer) external;
}
