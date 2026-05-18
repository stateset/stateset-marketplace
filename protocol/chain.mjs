/**
 * On-Chain Bridge — Ethers.js wrapper for marketplace contract interaction
 *
 * Provides a high-level API for:
 * - Connecting to Set Chain L2 (Anvil local or remote)
 * - Reading marketplace state (listings, orders, escrow, reputation)
 * - Executing transactions (create listing, purchase, fulfill, etc.)
 * - Deploying contracts
 *
 * Auto-detects if Anvil is running; returns null bridge if not.
 */

import { randomBytes } from 'crypto';

const CHAIN_RPC = 'http://localhost:8545';
const CHAIN_ID = 84532001;

// Anvil's default funded accounts
const ANVIL_ACCOUNTS = [
  { address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266', key: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80' },
  { address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8', key: '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d' },
  { address: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC', key: '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a' },
  { address: '0x90F79bf6EB2c4f870365E785982E1f101E93b906', key: '0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6' },
  { address: '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65', key: '0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a' },
];

/**
 * Check if Anvil is running
 */
export async function isChainAvailable(rpcUrl = CHAIN_RPC) {
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_chainId', params: [], id: 1 }),
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return false;
    const data = await res.json();
    return data.result != null;
  } catch {
    return false;
  }
}

/**
 * Create an on-chain bridge.
 * Returns null if ethers is not available or chain is not running.
 */
export async function createChainBridge({ rpcUrl = CHAIN_RPC, contracts = {} } = {}) {
  let ethers;
  try {
    ethers = await import('ethers');
  } catch {
    return null;
  }

  const chainUp = await isChainAvailable(rpcUrl);
  if (!chainUp) return null;

  const provider = new ethers.JsonRpcProvider(rpcUrl);

  // Create signers from Anvil accounts
  const signers = ANVIL_ACCOUNTS.map(a => new ethers.Wallet(a.key, provider));

  return {
    provider,
    signers,
    ethers,
    chainId: CHAIN_ID,

    /**
     * Get a signer by index (0-4 are Anvil's funded accounts)
     */
    getSigner(index = 0) {
      return signers[index];
    },

    /**
     * Generate a deterministic wallet address for an agent
     */
    getAgentWallet(agentId) {
      const idx = Math.abs(hashCode(agentId)) % signers.length;
      return signers[idx];
    },

    /**
     * Deploy all marketplace contracts
     */
    async deployMarketplace() {
      const deployer = signers[0];

      // Deploy Escrow
      const escrowFactory = new ethers.ContractFactory(ESCROW_ABI, ESCROW_BYTECODE, deployer);
      const escrow = await escrowFactory.deploy();
      await escrow.waitForDeployment();

      // Deploy Marketplace
      const marketplaceFactory = new ethers.ContractFactory(MARKETPLACE_ABI, MARKETPLACE_BYTECODE, deployer);
      const marketplace = await marketplaceFactory.deploy(await escrow.getAddress());
      await marketplace.waitForDeployment();

      // Deploy Reputation
      const reputationFactory = new ethers.ContractFactory(REPUTATION_ABI, REPUTATION_BYTECODE, deployer);
      const reputation = await reputationFactory.deploy(await marketplace.getAddress());
      await reputation.waitForDeployment();

      return {
        escrow: { address: await escrow.getAddress(), contract: escrow },
        marketplace: { address: await marketplace.getAddress(), contract: marketplace },
        reputation: { address: await reputation.getAddress(), contract: reputation },
      };
    },

    /**
     * Connect to already-deployed contracts
     */
    connectContracts({ escrowAddr, marketplaceAddr, reputationAddr }, signer = signers[0]) {
      return {
        escrow: new ethers.Contract(escrowAddr, ESCROW_ABI, signer),
        marketplace: new ethers.Contract(marketplaceAddr, MARKETPLACE_ABI, signer),
        reputation: new ethers.Contract(reputationAddr, REPUTATION_ABI, signer),
      };
    },

    // ─── Marketplace Operations ─────────────────────────────────────

    /**
     * Create a listing on-chain
     */
    async createListing(marketplace, signer, { listingId, price, metadataHash, vesEventHash }) {
      const tx = await marketplace.connect(signer).createListing(
        listingId,
        ethers.parseEther(price.toString()),
        metadataHash,
        vesEventHash,
      );
      return tx.wait();
    },

    /**
     * Purchase a listing on-chain (creates escrow)
     */
    async purchase(marketplace, signer, { orderId, listingId, vesEventHash, value }) {
      const tx = await marketplace.connect(signer).purchase(
        orderId,
        listingId,
        vesEventHash,
        { value: ethers.parseEther(value.toString()) },
      );
      return tx.wait();
    },

    /**
     * Update order status on-chain
     */
    async updateOrderStatus(marketplace, signer, { orderId, status, vesEventHash }) {
      const tx = await marketplace.connect(signer).updateOrderStatus(
        orderId,
        status,
        vesEventHash,
      );
      return tx.wait();
    },

    /**
     * Read listing from chain
     */
    async getListing(marketplace, listingId) {
      return marketplace.getListing(listingId);
    },

    /**
     * Read order from chain
     */
    async getOrder(marketplace, orderId) {
      return marketplace.getOrder(orderId);
    },

    /**
     * Read escrow state from chain
     */
    async getEscrow(escrow, escrowId) {
      return escrow.getEscrow(escrowId);
    },

    /**
     * Read reputation from chain
     */
    async getReputation(reputation, address) {
      return reputation.getReputation(address);
    },

    /**
     * Get current block number
     */
    async getBlockNumber() {
      return provider.getBlockNumber();
    },

    /**
     * Get ETH balance
     */
    async getBalance(address) {
      const bal = await provider.getBalance(address);
      return ethers.formatEther(bal);
    },
  };
}

function hashCode(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  return hash;
}

// ─── Contract ABIs (minimal, for on-chain interaction) ──────────────
// In production these would be loaded from forge build artifacts

const MARKETPLACE_ABI = [
  'function createListing(bytes32 id, uint256 price, bytes32 metadataHash, bytes32 vesEventHash) external',
  'function cancelListing(bytes32 id) external',
  'function purchase(bytes32 orderId, bytes32 listingId, bytes32 vesEventHash) external payable',
  'function updateOrderStatus(bytes32 orderId, uint8 status, bytes32 vesEventHash) external',
  'function resolveDispute(bytes32 orderId, bool favorBuyer) external',
  'function approveAgent(address agent) external',
  'function revokeAgent(address agent) external',
  'function addArbiter(address arbiter) external',
  'function getListing(bytes32 id) external view returns (tuple(address seller, uint256 price, bytes32 metadataHash, bytes32 vesEventHash, uint8 status, uint64 createdAt))',
  'function getOrder(bytes32 id) external view returns (tuple(bytes32 listingId, address buyer, address seller, uint256 amount, bytes32 escrowId, uint8 status, bytes32 vesEventHash, uint64 createdAt))',
  'function getSellerListings(address seller) external view returns (bytes32[])',
  'function getBuyerOrders(address buyer) external view returns (bytes32[])',
  'function owner() external view returns (address)',
  'function escrow() external view returns (address)',
  'event ListingCreated(bytes32 indexed id, address indexed seller, uint256 price, bytes32 vesEventHash)',
  'event OrderCreated(bytes32 indexed orderId, bytes32 indexed listingId, address indexed buyer, bytes32 escrowId)',
  'event OrderStatusChanged(bytes32 indexed orderId, uint8 status, bytes32 vesEventHash)',
];

const ESCROW_ABI = [
  'function createEscrow(bytes32 id, bytes32 orderId, address buyer, address seller, address arbiter, uint8 conditionsRequired, uint64 duration) external payable',
  'function fulfillCondition(bytes32 id, bytes32 conditionHash, bytes32 vesProofHash) external',
  'function release(bytes32 id) external',
  'function dispute(bytes32 id) external',
  'function refund(bytes32 id) external',
  'function getEscrow(bytes32 id) external view returns (tuple(bytes32 orderId, address buyer, address seller, address arbiter, uint256 amount, uint8 status, uint8 conditionsRequired, uint8 conditionsMet, bytes32 vesCommitmentHash, uint64 createdAt, uint64 expiresAt))',
  'function isConditionFulfilled(bytes32 id, bytes32 conditionHash) external view returns (bool)',
  'event EscrowCreated(bytes32 indexed id, bytes32 indexed orderId, address buyer, address seller, uint256 amount)',
  'event EscrowReleased(bytes32 indexed id, address seller, uint256 amount)',
  'event EscrowRefunded(bytes32 indexed id, address buyer, uint256 amount)',
];

const REPUTATION_ABI = [
  'function submitReview(bytes32 orderId, address subject, uint8 rating, bytes32 contentHash, bytes32 purchaseProofHash) external',
  'function getReputation(address subject) external view returns (tuple(uint256 totalReviews, uint256 totalRating, uint256 verifiedReviews, uint256 verifiedRating, uint64 lastUpdated))',
  'function getReview(bytes32 orderId) external view returns (tuple(bytes32 orderId, address reviewer, address subject, uint8 rating, bytes32 contentHash, bytes32 purchaseProofHash, bool verified, uint64 timestamp))',
  'function getReviewCount(address subject) external view returns (uint256)',
  'function getAverageRating(address subject) external view returns (uint256 avg, uint256 count)',
  'function getVerifiedAverageRating(address subject) external view returns (uint256 avg, uint256 count)',
  'event ReviewSubmitted(bytes32 indexed orderId, address indexed reviewer, address indexed subject, uint8 rating, bool verified)',
];

// Load bytecodes from forge build artifacts if available
let ESCROW_BYTECODE = '0x';
let MARKETPLACE_BYTECODE = '0x';
let REPUTATION_BYTECODE = '0x';

try {
  const fs = await import('fs');
  const path = await import('path');
  const ARTIFACTS = path.join(import.meta.dirname || '.', '..', 'contracts', 'out');

  function loadBytecode(contractName) {
    try {
      const artifact = JSON.parse(fs.readFileSync(path.join(ARTIFACTS, `${contractName}.sol`, `${contractName}.json`), 'utf-8'));
      return artifact.bytecode?.object || '0x';
    } catch { return '0x'; }
  }

  ESCROW_BYTECODE = loadBytecode('StateSetEscrow');
  MARKETPLACE_BYTECODE = loadBytecode('StateSetMarketplace');
  REPUTATION_BYTECODE = loadBytecode('StateSetReputation');
} catch {
  // Forge artifacts not available — deployMarketplace() will fail gracefully
}
