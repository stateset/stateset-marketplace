// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IEscrow {
    enum EscrowStatus { Created, Funded, ConditionsMet, Released, Disputed, Refunded }

    struct Escrow {
        bytes32 orderId;
        address buyer;
        address seller;
        address arbiter;
        uint256 amount;
        EscrowStatus status;
        uint8 conditionsRequired;
        uint8 conditionsMet;
        bytes32 vesCommitmentHash;
        uint64 createdAt;
        uint64 expiresAt;
    }

    event EscrowCreated(bytes32 indexed id, bytes32 indexed orderId, address buyer, address seller, uint256 amount);
    event EscrowFunded(bytes32 indexed id, uint256 amount);
    event ConditionFulfilled(bytes32 indexed id, bytes32 conditionHash, uint8 conditionsMet, uint8 conditionsRequired);
    event EscrowReleased(bytes32 indexed id, address seller, uint256 amount);
    event EscrowDisputed(bytes32 indexed id, address initiator);
    event EscrowRefunded(bytes32 indexed id, address buyer, uint256 amount);

    function createEscrow(bytes32 id, bytes32 orderId, address buyer, address seller, address arbiter, uint8 conditionsRequired, uint64 duration) external payable;
    function fulfillCondition(bytes32 id, bytes32 conditionHash, bytes32 vesProofHash) external;
    function release(bytes32 id) external;
    function arbiterRelease(bytes32 id) external;
    function dispute(bytes32 id) external;
    function refund(bytes32 id) external;
    function getEscrow(bytes32 id) external view returns (Escrow memory);
    function isConditionFulfilled(bytes32 id, bytes32 conditionHash) external view returns (bool);
}
