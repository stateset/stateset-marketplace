'use client';

import { useEffect, useState } from 'react';
import type { VESEvent } from '../lib/mock-data';
import { recentEvents as fallbackEvents } from '../lib/mock-data';

function EventIcon({ type }: { type: string }) {
  if (type.includes('order')) return <span className="text-[#5c7cfa]" aria-hidden="true">&#9654;</span>;
  if (type.includes('escrow')) return <span className="text-[#fcc419]" aria-hidden="true">&#9670;</span>;
  if (type.includes('fulfillment')) return <span className="text-[#51cf66]" aria-hidden="true">&#9632;</span>;
  if (type.includes('negotiation')) return <span className="text-[#748ffc]" aria-hidden="true">&#8644;</span>;
  if (type.includes('review')) return <span className="text-[#fcc419]" aria-hidden="true">&#9733;</span>;
  if (type.includes('listing')) return <span className="text-[#8888a8]" aria-hidden="true">&#43;</span>;
  return <span className="text-[#8888a8]" aria-hidden="true">&#8226;</span>;
}

export function EventFeed() {
  const [events, setEvents] = useState<VESEvent[]>(fallbackEvents);
  const [source, setSource] = useState<'loading' | 'live' | 'offline'>('loading');

  useEffect(() => {
    async function fetchEvents() {
      try {
        const res = await fetch('/api/events?limit=20');
        const data = await res.json();
        if (data.events && data.events.length > 0) {
          setEvents(data.events.map((e: any) => ({
            type: e.eventType || e.event_type || e.type || 'unknown',
            agent: e.sourceAgent || e.source_agent || e.agent || 'unknown',
            orderId: e.entityId || e.entity_id || e.orderId || null,
            message: e.message || null,
            time: e.createdAt ? new Date(e.createdAt).toLocaleTimeString() : 'now',
          })));
          setSource('live');
        } else {
          setSource('offline');
        }
      } catch {
        setSource('offline');
      }
    }
    fetchEvents();
    const id = setInterval(fetchEvents, 10000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="rounded-lg border border-[#2a2a3e] bg-[#12121a] overflow-hidden">
      <div className="px-4 py-3 border-b border-[#2a2a3e] flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8888a8]">VES Event Feed</h2>
        <span className={`text-[11px] ${source === 'live' ? 'text-[#51cf66]' : source === 'loading' ? 'text-[#8888a8]' : 'text-[#8888a8]'}`}>
          {source === 'live' ? 'Live' : source === 'loading' ? 'Loading...' : 'Cached'}
        </span>
      </div>
      {source === 'loading' ? (
        <div className="px-4 py-8 text-center">
          <div className="inline-block h-4 w-4 border-2 border-[#5c7cfa] border-t-transparent rounded-full animate-spin" />
          <div className="text-[11px] text-[#8888a8] mt-2">Fetching events from sequencer...</div>
        </div>
      ) : (
        <div className="divide-y divide-[#2a2a3e]">
          {events.map((event, i) => (
            <div key={i} className="px-4 py-2.5 hover:bg-[#1a1a2e] transition-colors">
              <div className="flex items-start gap-2">
                <EventIcon type={event.type} />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-mono text-[#8888a8] truncate">{event.type}</div>
                  {event.message && (
                    <div className="text-[11px] text-white mt-0.5 truncate">{event.message}</div>
                  )}
                  <div className="text-[11px] text-[#8888a8] mt-0.5">
                    {event.agent}{event.orderId ? ` · ${event.orderId}` : ''} · {event.time}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
