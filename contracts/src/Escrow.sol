// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./interfaces/IEscrow.sol";

/// @title StateSet Escrow — Multi-condition programmable escrow with VES proof anchoring
/// @notice Funds are held until all conditions are fulfilled (verified by VES events / STARK proofs)
contract StateSetEscrow is IEscrow {
    mapping(bytes32 => Escrow) public escrows;
    mapping(bytes32 => mapping(bytes32 => bool)) public conditionFulfilled;
    mapping(bytes32 => mapping(address => bool)) public authorizedCallers;

    // Reentrancy guard
    uint256 private constant _NOT_ENTERED = 1;
    uint256 private constant _ENTERED = 2;
    uint256 private _status = _NOT_ENTERED;

    modifier nonReentrant() {
        require(_status != _ENTERED, "ReentrancyGuard: reentrant call");
        _status = _ENTERED;
        _;
        _status = _NOT_ENTERED;
    }

    modifier onlyAuthorized(bytes32 id) {
        require(
            msg.sender == escrows[id].buyer ||
            msg.sender == escrows[id].seller ||
            msg.sender == escrows[id].arbiter ||
            authorizedCallers[id][msg.sender],
            "Not authorized"
        );
        _;
    }

    modifier escrowExists(bytes32 id) {
        require(escrows[id].createdAt > 0, "Escrow does not exist");
        _;
    }

    // ─── Core ───────────────────────────────────────────────────────────

    /// @notice Creates a new escrow. Caller must send ETH equal to escrow amount.
    /// @param buyer The actual buyer address (not msg.sender — allows marketplace to create on behalf of buyer)
    function createEscrow(
        bytes32 id,
        bytes32 orderId,
        address buyer,
        address seller,
        address arbiter,
        uint8 conditionsRequired,
        uint64 duration
    ) external payable {
        require(escrows[id].createdAt == 0, "Escrow already exists");
        require(msg.value > 0, "Must fund escrow");
        require(conditionsRequired > 0, "Need at least 1 condition");
        require(buyer != address(0) && seller != address(0), "Invalid addresses");

        escrows[id] = Escrow({
            orderId: orderId,
            buyer: buyer,
            seller: seller,
            arbiter: arbiter,
            amount: msg.value,
            status: EscrowStatus.Funded,
            conditionsRequired: conditionsRequired,
            conditionsMet: 0,
            vesCommitmentHash: bytes32(0),
            createdAt: uint64(block.timestamp),
            expiresAt: uint64(block.timestamp) + duration
        });

        authorizedCallers[id][arbiter] = true;

        emit EscrowCreated(id, orderId, buyer, seller, msg.value);
        emit EscrowFunded(id, msg.value);
    }

    function fulfillCondition(
        bytes32 id,
        bytes32 conditionHash,
        bytes32 vesProofHash
    ) external escrowExists(id) onlyAuthorized(id) {
        Escrow storage e = escrows[id];
        require(e.status == EscrowStatus.Funded, "Escrow not in funded state");
        require(!conditionFulfilled[id][conditionHash], "Condition already fulfilled");

        conditionFulfilled[id][conditionHash] = true;
        e.conditionsMet++;

        e.vesCommitmentHash = keccak256(abi.encodePacked(e.vesCommitmentHash, vesProofHash));

        emit ConditionFulfilled(id, conditionHash, e.conditionsMet, e.conditionsRequired);

        if (e.conditionsMet >= e.conditionsRequired) {
            e.status = EscrowStatus.ConditionsMet;
        }
    }

    /// @notice Release funds to seller. Only when ALL conditions are met.
    function release(bytes32 id) external nonReentrant escrowExists(id) onlyAuthorized(id) {
        Escrow storage e = escrows[id];
        require(e.status == EscrowStatus.ConditionsMet, "All conditions must be met before release");

        uint256 amount = e.amount;
        e.amount = 0;
        e.status = EscrowStatus.Released;

        (bool sent,) = payable(e.seller).call{value: amount}("");
        require(sent, "Transfer to seller failed");

        emit EscrowReleased(id, e.seller, amount);
    }

    /// @notice Dispute an escrow. Buyer, seller, or authorized callers (marketplace) can initiate.
    function dispute(bytes32 id) external escrowExists(id) onlyAuthorized(id) {
        Escrow storage e = escrows[id];
        require(
            e.status == EscrowStatus.Funded || e.status == EscrowStatus.ConditionsMet,
            "Cannot dispute in current state"
        );

        e.status = EscrowStatus.Disputed;
        emit EscrowDisputed(id, msg.sender);
    }

    /// @notice Arbiter can release funds to seller on a disputed escrow (e.g., ruling in seller's favor
    ///         when conditions were not yet met). Bypasses the ConditionsMet requirement.
    function arbiterRelease(bytes32 id) external nonReentrant escrowExists(id) {
        Escrow storage e = escrows[id];
        require(e.status == EscrowStatus.Disputed, "Must be disputed");
        require(
            msg.sender == e.arbiter || authorizedCallers[id][msg.sender],
            "Only arbiter can force release"
        );

        uint256 amount = e.amount;
        e.amount = 0;
        e.status = EscrowStatus.Released;

        (bool sent,) = payable(e.seller).call{value: amount}("");
        require(sent, "Transfer to seller failed");

        emit EscrowReleased(id, e.seller, amount);
    }

    /// @notice Refund buyer. Allowed when disputed (by arbiter) or expired (by anyone).
    function refund(bytes32 id) external nonReentrant escrowExists(id) {
        Escrow storage e = escrows[id];

        bool isDisputed = e.status == EscrowStatus.Disputed;
        bool isExpired = e.status == EscrowStatus.Funded && block.timestamp > e.expiresAt;

        if (isDisputed) {
            // Only arbiter can refund a disputed escrow
            require(
                msg.sender == e.arbiter || authorizedCallers[id][msg.sender],
                "Only arbiter can refund disputed escrow"
            );
        } else if (isExpired) {
            // Anyone can trigger refund of expired escrow
        } else {
            revert("Cannot refund: not disputed or expired");
        }

        uint256 amount = e.amount;
        address buyer = e.buyer;
        e.amount = 0;
        e.status = EscrowStatus.Refunded;

        (bool sent,) = payable(buyer).call{value: amount}("");
        require(sent, "Transfer to buyer failed");

        emit EscrowRefunded(id, buyer, amount);
    }

    // ─── Views ──────────────────────────────────────────────────────────

    function getEscrow(bytes32 id) external view returns (Escrow memory) {
        return escrows[id];
    }

    function isConditionFulfilled(bytes32 id, bytes32 conditionHash) external view returns (bool) {
        return conditionFulfilled[id][conditionHash];
    }
}
