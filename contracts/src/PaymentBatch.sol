// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./interfaces/IEscrow.sol";

/// @title SetPaymentBatch — On-chain x402 payment settlement with Merkle proofs
/// @notice Batches x402 payment intents from the VES sequencer and settles them atomically.
///         Each batch has a Merkle root; individual payments can be verified via inclusion proofs.
contract SetPaymentBatch {
    // ─── Types ──────────────────────────────────────────────────────────

    struct PaymentIntent {
        bytes32 intentId;
        address payer;
        address payee;
        uint256 amount;
        address asset;          // ERC20 token address (address(0) for native ETH)
        uint64  validUntil;
        uint256 nonce;
    }

    struct Batch {
        bytes32 merkleRoot;
        uint64  sequenceStart;
        uint64  sequenceEnd;
        uint32  paymentCount;
        uint256 totalAmount;
        uint64  settledAt;
        bool    settled;
    }

    struct AssetConfig {
        bool    enabled;
        uint256 minAmount;       // Minimum per-payment (6 decimal units)
        uint256 maxAmount;       // Maximum per-payment
        uint256 dailyLimit;      // Daily volume cap
        uint256 dailyVolume;     // Current day's volume
        uint256 lastDayReset;    // Last reset timestamp
    }

    // ─── State ──────────────────────────────────────────────────────────

    address public owner;
    address public sequencer;    // Only the sequencer can submit batches

    mapping(bytes32 => Batch) public batches;
    mapping(bytes32 => bool)  public settledIntents;  // intentId => settled
    mapping(address => mapping(uint256 => bool)) public usedNonces; // payer => nonce => used
    mapping(address => AssetConfig) public assetConfigs;

    uint256 public totalBatches;
    uint256 public totalSettled;
    uint256 public totalVolume;

    // ─── Events ─────────────────────────────────────────────────────────

    event BatchSettled(bytes32 indexed batchId, bytes32 merkleRoot, uint32 paymentCount, uint256 totalAmount);
    event PaymentSettled(bytes32 indexed intentId, address indexed payer, address indexed payee, uint256 amount, address asset);
    event AssetConfigured(address indexed asset, bool enabled, uint256 minAmount, uint256 maxAmount, uint256 dailyLimit);

    // ─── Reentrancy Guard ──────────────────────────────────────────────

    uint256 private constant _NOT_ENTERED = 1;
    uint256 private constant _ENTERED = 2;
    uint256 private _status = _NOT_ENTERED;

    modifier nonReentrant() {
        require(_status != _ENTERED, "ReentrancyGuard: reentrant call");
        _status = _ENTERED;
        _;
        _status = _NOT_ENTERED;
    }

    // ─── Modifiers ──────────────────────────────────────────────────────

    modifier onlyOwner() {
        require(msg.sender == owner, "Not owner");
        _;
    }

    modifier onlySequencer() {
        require(msg.sender == sequencer, "Not sequencer");
        _;
    }

    // ─── Constructor ────────────────────────────────────────────────────

    constructor(address _sequencer) {
        owner = msg.sender;
        sequencer = _sequencer;
    }

    // ─── Admin ──────────────────────────────────────────────────────────

    function configureAsset(
        address asset,
        bool enabled,
        uint256 minAmount,
        uint256 maxAmount,
        uint256 dailyLimit
    ) external onlyOwner {
        assetConfigs[asset] = AssetConfig({
            enabled: enabled,
            minAmount: minAmount,
            maxAmount: maxAmount,
            dailyLimit: dailyLimit,
            dailyVolume: 0,
            lastDayReset: block.timestamp
        });
        emit AssetConfigured(asset, enabled, minAmount, maxAmount, dailyLimit);
    }

    function setSequencer(address _sequencer) external onlyOwner {
        sequencer = _sequencer;
    }

    // ─── Batch Settlement ───────────────────────────────────────────────

    /**
     * @notice Settle a batch of x402 payment intents atomically.
     * @param batchId      Unique batch identifier
     * @param merkleRoot   Merkle root of all intent hashes in the batch
     * @param seqStart     First sequence number in batch
     * @param seqEnd       Last sequence number in batch
     * @param payments     Array of payment intents to execute
     */
    function settleBatch(
        bytes32 batchId,
        bytes32 merkleRoot,
        uint64 seqStart,
        uint64 seqEnd,
        PaymentIntent[] calldata payments
    ) external onlySequencer nonReentrant {
        require(!batches[batchId].settled, "Batch already settled");
        require(payments.length > 0, "Empty batch");

        uint256 batchTotal = 0;

        for (uint256 i = 0; i < payments.length; i++) {
            PaymentIntent calldata p = payments[i];

            // Validate
            require(!settledIntents[p.intentId], "Intent already settled");
            require(block.timestamp <= p.validUntil, "Payment expired");
            require(!usedNonces[p.payer][p.nonce], "Nonce already used");
            require(p.amount > 0, "Zero amount");

            // Mark as used
            settledIntents[p.intentId] = true;
            usedNonces[p.payer][p.nonce] = true;

            // Execute transfer
            if (p.asset == address(0)) {
                // Native ETH (requires contract to hold ETH)
                (bool sent,) = payable(p.payee).call{value: p.amount}("");
                require(sent, "ETH transfer failed");
            } else {
                // ERC20 transfer
                _checkAssetLimits(p.asset, p.amount);
                _safeTransferFrom(p.asset, p.payer, p.payee, p.amount);
            }

            batchTotal += p.amount;
            emit PaymentSettled(p.intentId, p.payer, p.payee, p.amount, p.asset);
        }

        batches[batchId] = Batch({
            merkleRoot: merkleRoot,
            sequenceStart: seqStart,
            sequenceEnd: seqEnd,
            paymentCount: uint32(payments.length),
            totalAmount: batchTotal,
            settledAt: uint64(block.timestamp),
            settled: true
        });

        totalBatches++;
        totalSettled += payments.length;
        totalVolume += batchTotal;

        emit BatchSettled(batchId, merkleRoot, uint32(payments.length), batchTotal);
    }

    // ─── Merkle Verification ────────────────────────────────────────────

    /**
     * @notice Verify that a payment intent was included in a settled batch.
     * @param batchId   Batch to verify against
     * @param intentId  Hash of the payment intent (leaf)
     * @param proof     Merkle proof (sibling hashes)
     * @param index     Leaf index in the tree
     */
    function verifyPaymentInclusion(
        bytes32 batchId,
        bytes32 intentId,
        bytes32[] calldata proof,
        uint256 index
    ) external view returns (bool) {
        Batch memory b = batches[batchId];
        require(b.settled, "Batch not settled");

        bytes32 computedHash = intentId;
        for (uint256 i = 0; i < proof.length; i++) {
            if (index % 2 == 0) {
                computedHash = keccak256(abi.encodePacked(computedHash, proof[i]));
            } else {
                computedHash = keccak256(abi.encodePacked(proof[i], computedHash));
            }
            index = index / 2;
        }

        return computedHash == b.merkleRoot;
    }

    // ─── Views ──────────────────────────────────────────────────────────

    function getBatch(bytes32 batchId) external view returns (Batch memory) {
        return batches[batchId];
    }

    function isIntentSettled(bytes32 intentId) external view returns (bool) {
        return settledIntents[intentId];
    }

    function isNonceUsed(address payer, uint256 nonce) external view returns (bool) {
        return usedNonces[payer][nonce];
    }

    // ─── Internal ───────────────────────────────────────────────────────

    function _checkAssetLimits(address asset, uint256 amount) internal {
        AssetConfig storage config = assetConfigs[asset];
        require(config.enabled, "Asset not configured or disabled");

        require(amount >= config.minAmount, "Below minimum");
        require(amount <= config.maxAmount, "Above maximum");

        // Reset daily volume if new day
        if (block.timestamp - config.lastDayReset >= 1 days) {
            config.dailyVolume = 0;
            config.lastDayReset = block.timestamp;
        }

        config.dailyVolume += amount;
        require(config.dailyVolume <= config.dailyLimit, "Daily limit exceeded");
    }

    function _safeTransferFrom(address token, address from, address to, uint256 amount) internal {
        (bool success, bytes memory data) = token.call(
            abi.encodeWithSelector(0x23b872dd, from, to, amount) // transferFrom(address,address,uint256)
        );
        require(success && (data.length == 0 || abi.decode(data, (bool))), "Transfer failed");
    }

    // Accept ETH for native payment settlement
    receive() external payable {}
}
