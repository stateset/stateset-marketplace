// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IReputation {
    struct Review {
        bytes32 orderId;
        address reviewer;
        address subject;
        uint8 rating;
        bytes32 contentHash;
        bytes32 purchaseProofHash; // Optional attachment reference, never a verdict.
        bool verified;
        uint64 timestamp;
    }

    struct ReputationScore {
        uint256 totalReviews;
        uint256 totalRating;
        uint256 verifiedReviews;
        uint256 verifiedRating;
        uint64 lastUpdated;
    }

    event ReviewSubmitted(bytes32 indexed orderId, address indexed reviewer, address indexed subject, uint8 rating, bool verified);
    event ReputationUpdated(address indexed subject, uint256 totalReviews, uint256 totalRating, uint256 verifiedReviews, uint256 verifiedRating);

    function submitReview(bytes32 orderId, address subject, uint8 rating, bytes32 contentHash, bytes32 purchaseProofHash) external;
    function getReputation(address subject) external view returns (ReputationScore memory);
    function getReview(bytes32 orderId) external view returns (Review memory);
    function getReviewCount(address subject) external view returns (uint256);
    /// @notice Checks buyer and order status only, independently of any review proof.
    function isVerifiedPurchase(bytes32 orderId, address buyer) external view returns (bool);
    function getAverageRating(address subject) external view returns (uint256 avg, uint256 count);
    function getVerifiedAverageRating(address subject) external view returns (uint256 avg, uint256 count);
}
