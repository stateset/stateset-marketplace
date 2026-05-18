/**
 * VES Sequencer Client — Wraps the iCommerce CLI sync engine
 *
 * Provides Ed25519 key generation, event signing, outbox persistence,
 * and push to the VES sequencer. Falls back to local-only mode when
 * the sequencer is unreachable.
 */

import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import os from 'os';

const CLI_PATH = '/home/dom/stateset-icommerce/cli';
const SEQUENCER_URL = 'http://localhost:8080';
const API_KEY = 'ss_dev_admin_key_local';

/**
 * Check if the VES sequencer is reachable
 */
export async function isSequencerAvailable(url = SEQUENCER_URL) {
  try {
    const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Load the CLI sync modules dynamically
 * Returns null if the CLI is not available
 */
async function loadSyncModules() {
  try {
    const { AgentKeyManager } = await import(`${CLI_PATH}/src/sync/keys.js`);
    const { createOutbox } = await import(`${CLI_PATH}/src/sync/outbox.js`);
    const { bufferToHex } = await import(`${CLI_PATH}/src/sync/crypto.js`);
    const { createSyncEngine } = await import(`${CLI_PATH}/src/sync/engine.js`);
    const { SyncConfig } = await import(`${CLI_PATH}/src/sync/config.js`);
    // Dynamic import of better-sqlite3 (used by outbox)
    const Database = (await import('better-sqlite3')).default;
    return { AgentKeyManager, createOutbox, bufferToHex, createSyncEngine, SyncConfig, Database };
  } catch (err) {
    return null;
  }
}

/**
 * Create a marketplace agent context with VES sequencer integration
 *
 * @param {Object} opts
 * @param {string} opts.agentId - Unique agent ID (UUID)
 * @param {string} opts.tenantId - Tenant ID (UUID)
 * @param {string} opts.storeId - Store ID (UUID)
 * @param {string} [opts.sequencerUrl] - Sequencer URL
 * @param {string} [opts.apiKey] - API key
 * @returns {AgentContext} Agent context with appendEvent and push methods
 */
export async function createAgentContext(opts) {
  const {
    agentId,
    tenantId,
    storeId,
    sequencerUrl = SEQUENCER_URL,
    apiKey = API_KEY,
  } = opts;

  const modules = await loadSyncModules();
  const sequencerUp = await isSequencerAvailable(sequencerUrl);

  if (modules && sequencerUp) {
    return createLiveContext({ agentId, tenantId, storeId, sequencerUrl, apiKey, modules });
  }

  // Fallback to local-only mode
  return createLocalContext({ agentId, tenantId, storeId });
}

/**
 * Live context — full VES v1.0 with Ed25519 signing + sequencer push
 */
async function createLiveContext({ agentId, tenantId, storeId, sequencerUrl, apiKey, modules }) {
  const { AgentKeyManager, createOutbox, bufferToHex, createSyncEngine, SyncConfig, Database } = modules;

  // Set up config directory for this agent
  const configDir = path.join(os.tmpdir(), 'stateset-marketplace', agentId);
  fs.mkdirSync(configDir, { recursive: true });

  // Generate Ed25519 signing key
  const keyManager = new AgentKeyManager(configDir);
  const signingKey = await keyManager.generateSigningKey(agentId);

  // Register public key with sequencer
  const regRes = await fetch(`${sequencerUrl}/api/v1/agents/keys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey },
    body: JSON.stringify({
      tenantId,
      agentId,
      keyId: signingKey.keyId,
      publicKey: bufferToHex(signingKey.publicKey),
    }),
  });

  if (!regRes.ok) {
    const err = await regRes.text();
    throw new Error(`Key registration failed: ${err}`);
  }

  // Create sync config
  const syncConfig = {
    version: 1,
    sequencer: { url: sequencerUrl, tls: false },
    identity: { tenantId, storeId, agentId },
    auth: { apiKey },
    sync: {
      batchSize: 100,
      syncIntervalMs: 5000,
      conflictResolution: 'remote-wins',
      retryPolicy: { maxRetries: 3, baseDelay: 1000, maxDelay: 30000 },
    },
  };
  const configPath = path.join(configDir, 'sync.json');
  fs.writeFileSync(configPath, JSON.stringify(syncConfig, null, 2));

  // Create outbox (SQLite-backed)
  const dbPath = path.join(configDir, 'outbox.db');
  const db = new Database(dbPath);
  const outbox = createOutbox(db, { configDir });
  outbox.initialize();
  outbox.updateSyncState({ agentId, tenantId, storeId });

  return {
    mode: 'live',
    agentId,
    tenantId,
    storeId,
    events: [],

    /**
     * Append a VES v1.0 event to the outbox (signed with Ed25519)
     */
    async appendEvent({ entityType, entityId, eventType, payload, commandId }) {
      const localSeq = await outbox.append({
        tenantId,
        storeId,
        sourceAgent: agentId,
        entityType,
        entityId,
        eventType,
        payload,
        commandId: commandId || `${eventType}:${entityId}:${Date.now()}`,
      });
      this.events.push({ entityType, entityId, eventType, localSeq });
      return localSeq;
    },

    /**
     * Push all pending events to the sequencer
     */
    async push() {
      const config = new SyncConfig(JSON.parse(fs.readFileSync(configPath, 'utf-8')));
      const engine = createSyncEngine({ db, config });
      await engine.initialize();
      const result = await engine.push();
      await engine.shutdown();
      return result;
    },

    /**
     * Get outbox stats
     */
    getStats() {
      return outbox.getStats();
    },

    /**
     * Cleanup
     */
    close() {
      db.close();
    },
  };
}

/**
 * Local context — VES-structured events in memory, no signing or network
 */
function createLocalContext({ agentId, tenantId, storeId }) {
  let seq = 0;

  return {
    mode: 'local',
    agentId,
    tenantId,
    storeId,
    events: [],

    async appendEvent({ entityType, entityId, eventType, payload, commandId }) {
      seq++;
      const event = {
        eventId: randomUUID(),
        tenantId,
        storeId,
        sourceAgent: agentId,
        entityType,
        entityId,
        eventType,
        payload,
        vesVersion: 1,
        payloadKind: 0,
        commandId: commandId || `${eventType}:${entityId}:${Date.now()}`,
        localSeq: seq,
        createdAt: new Date().toISOString(),
      };
      this.events.push(event);
      return seq;
    },

    async push() {
      return { success: true, pushed: 0, note: 'local mode — events not pushed to sequencer' };
    },

    getStats() {
      return { total: this.events.length, pending: 0, synced: 0, mode: 'local' };
    },

    close() {},
  };
}
