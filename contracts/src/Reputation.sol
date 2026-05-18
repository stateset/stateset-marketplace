// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./interfaces/IReputation.sol";
import "./interfaces/IMarketplace.sol";

/// @title StateSet Reputation — Verified-purchase reviews with STARK proof anchoring
/// @notice Reviews require a completed order. The purchaseProofHash field is reserved for
///         STARK proof verification — currently it flags a review as "verified" if non-zero.
///         In production, this will call a STARK verifier contract.
contract StateSetReputation is IReputation {
    IMarketplace public immutable marketplace;

    mapping(bytes32 => Review) public reviews;
    mapping(address => ReputationScore) public scores;
    mapping(address => bytes32[]) public subjectReviews;

    modifier validRating(uint8 rating) {
        require(rating >= 1 && rating <= 5, "Rating must be 1-5");
        _;
    }

    constructor(address _marketplace) {
        marketplace = IMarketplace(_marketplace);
    }

    function submitReview(
        bytes32 orderId,
        address subject,
        uint8 rating,
        bytes32 contentHash,
        bytes32 purchaseProofHash
    ) external validRating(rating) {
        require(reviews[orderId].timestamp == 0, "Review already exists for order");

        IMarketplace.Order memory order = marketplace.getOrder(orderId);
        require(order.createdAt > 0, "Order does not exist");
        require(order.buyer == msg.sender, "Only buyer can review");
        require(
            order.status == IMarketplace.OrderStatus.Completed ||
            order.status == IMarketplace.OrderStatus.Delivered,
            "Order not completed"
        );
        require(order.seller == subject, "Subject must be the seller");

        // NOTE: In production, purchaseProofHash would be verified against a STARK verifier.
        // For now, any non-zero hash flags the review as "has proof attached".
        bool verified = purchaseProofHash != bytes32(0);

        reviews[orderId] = Review({
            orderId: orderId,
            reviewer: msg.sender,
            subject: subject,
            rating: rating,
            contentHash: contentHash,
            purchaseProofHash: purchaseProofHash,
            verified: verified,
            timestamp: uint64(block.timestamp)
        });

        ReputationScore storage score = scores[subject];
        score.totalReviews++;
        score.totalRating += rating;
        if (verified) {
            score.verifiedReviews++;
            score.verifiedRating += rating;
        }
        score.lastUpdated = uint64(block.timestamp);

        subjectReviews[subject].push(orderId);

        emit ReviewSubmitted(orderId, msg.sender, subject, rating, verified);
        // Emit raw values — let off-chain consumers compute averages to avoid integer truncation
        emit ReputationUpdated(subject, score.totalReviews, score.totalRating, score.verifiedReviews, score.verifiedRating);
    }

    function getReputation(address subject) external view returns (ReputationScore memory) {
        return scores[subject];
    }

    function getReview(bytes32 orderId) external view returns (Review memory) {
        return reviews[orderId];
    }

    function getReviewCount(address subject) external view returns (uint256) {
        return subjectReviews[subject].length;
    }

    function isVerifiedPurchase(bytes32 orderId, address buyer) external view returns (bool) {
        IMarketplace.Order memory order = marketplace.getOrder(orderId);
        return order.buyer == buyer && (
            order.status == IMarketplace.OrderStatus.Completed ||
            order.status == IMarketplace.OrderStatus.Delivered
        );
    }

    function getAverageRating(address subject) external view returns (uint256 avg, uint256 count) {
        ReputationScore memory s = scores[subject];
        if (s.totalReviews == 0) return (0, 0);
        return (s.totalRating * 100 / s.totalReviews, s.totalReviews); // x100 for 2 decimal precision
    }

    function getVerifiedAverageRating(address subject) external view returns (uint256 avg, uint256 count) {
        ReputationScore memory s = scores[subject];
        if (s.verifiedReviews == 0) return (0, 0);
        return (s.verifiedRating * 100 / s.verifiedReviews, s.verifiedReviews);
    }
}
