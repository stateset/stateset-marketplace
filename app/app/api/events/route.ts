import { NextResponse } from 'next/server';
import { getAuditEvents } from '../../../lib/marketplace-audit';

const SEQUENCER_URL = process.env.NEXT_PUBLIC_SEQUENCER_URL || 'http://localhost:8080';
const API_KEY = process.env.SEQUENCER_API_KEY || 'ss_dev_admin_key_local';

/**
 * Proxy endpoint to fetch VES events from the sequencer.
 * In production, this would query the sequencer's event store.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const limit = searchParams.get('limit') || '50';
  const entityType = searchParams.get('entityType');

  try {
    // Try to fetch from the sequencer
    const url = new URL(`${SEQUENCER_URL}/api/v1/ves/events`);
    if (entityType) url.searchParams.set('entityType', entityType);
    url.searchParams.set('limit', limit);

    const res = await fetch(url.toString(), {
      headers: {
        'x-api-key': API_KEY,
      },
      signal: AbortSignal.timeout(3000),
    });

    if (res.ok) {
      const data = await res.json();
      return NextResponse.json(data);
    }
  } catch {
    // Sequencer not available — return empty
  }

  const auditEvents = await getAuditEvents({ limit: Number(limit) || 50 });
  if (auditEvents.length > 0) {
    return NextResponse.json({
      events: auditEvents.map((event) => ({
        eventType: event.eventType,
        sourceAgent: event.actorId,
        entityId: event.entityId,
        entityType: event.entityType,
        message: event.message,
        createdAt: event.createdAt,
      })),
      source: 'marketplace-audit',
    });
  }

  return NextResponse.json({
    events: [],
    source: 'offline',
    message: 'Sequencer not available. Run demos to generate events.',
  });
}
