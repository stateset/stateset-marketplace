import { mkdirSync } from 'fs';
import { appendFile, readFile } from 'fs/promises';
import path from 'path';

const MARKETPLACE_DB_PATH =
  process.env.STATESET_MARKETPLACE_DB_PATH || path.join(process.cwd(), 'data', 'marketplace.db');
const AUDIT_STORE_PATH = path.join(path.dirname(MARKETPLACE_DB_PATH), 'marketplace-audit.jsonl');

export type AuditActorType = 'buyer' | 'seller' | 'system';

export interface MarketplaceAuditEvent {
  id: string;
  eventType: string;
  actorType: AuditActorType;
  actorId: string;
  entityType: 'cart' | 'order' | 'payment' | 'listing' | 'return' | 'review';
  entityId: string;
  message: string;
  metadata?: Record<string, string | number | boolean | null>;
  createdAt: string;
}

let auditQueue: Promise<unknown> = Promise.resolve();

function withAuditLock<T>(operation: () => Promise<T>): Promise<T> {
  const next = auditQueue.then(operation, operation);
  auditQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function auditId() {
  return `audit_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function appendAuditEvent(
  input: Omit<MarketplaceAuditEvent, 'id' | 'createdAt'>,
): Promise<MarketplaceAuditEvent> {
  return withAuditLock(async () => {
    mkdirSync(path.dirname(AUDIT_STORE_PATH), { recursive: true });
    const event: MarketplaceAuditEvent = {
      ...input,
      id: auditId(),
      createdAt: new Date().toISOString(),
    };
    await appendFile(AUDIT_STORE_PATH, `${JSON.stringify(event)}\n`);
    return event;
  });
}

export async function getAuditEvents(filters: {
  entityType?: MarketplaceAuditEvent['entityType'];
  entityId?: string;
  limit?: number;
} = {}): Promise<MarketplaceAuditEvent[]> {
  try {
    const raw = await readFile(AUDIT_STORE_PATH, 'utf8');
    const events = raw
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as MarketplaceAuditEvent)
      .filter((event) => {
        if (filters.entityType && event.entityType !== filters.entityType) {
          return false;
        }
        if (filters.entityId && event.entityId !== filters.entityId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    return events.slice(0, filters.limit || 100);
  } catch {
    return [];
  }
}
