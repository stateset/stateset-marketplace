import { agents, orders, recentEvents } from '../../../lib/mock-data';
import { notFound } from 'next/navigation';
import Link from 'next/link';

export default function AgentDetailPage({ params }: { params: { id: string } }) {
  const agent = agents.find(a => a.id === params.id);
  if (!agent) return notFound();

  const agentOrders = orders.filter(o =>
    o.buyerAgent === agent.id || o.sellerAgent === agent.id
  );
  const agentEvents = recentEvents.filter(e => e.agent === agent.id);

  const typeColors: Record<string, string> = {
    buyer: '#5c7cfa',
    seller: '#51cf66',
    fulfillment: '#fcc419',
    arbitration: '#748ffc',
  };
  const color = typeColors[agent.type] || '#8888a8';

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-xs text-[#8888a8]">
        <Link href="/agents" className="hover:text-white transition-colors">Agents</Link>
        <span>/</span>
        <span className="text-white">{agent.name}</span>
      </div>

      {/* Header */}
      <div className="rounded-lg border border-[#2a2a3e] bg-[#12121a] p-6">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg flex items-center justify-center text-lg font-bold" style={{ backgroundColor: `${color}20`, color }}>
                {agent.type[0].toUpperCase()}
              </div>
              <div>
                <h1 className="text-lg font-bold">{agent.name}</h1>
                <div className="text-xs font-mono text-[#8888a8]">{agent.id}</div>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className={`h-2 w-2 rounded-full ${
              agent.status === 'active' ? 'bg-[#51cf66] animate-pulse' :
              agent.status === 'negotiating' ? 'bg-[#fcc419] animate-pulse' :
              'bg-[#8888a8]'
            }`} />
            <span className="text-xs font-medium">{agent.status}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mt-6">
          {[
            { label: 'Type', value: agent.type },
            { label: 'Orders', value: agent.orders },
            { label: 'VES Events', value: agent.events },
            { label: 'Reputation', value: `${agent.reputation}/5` },
            { label: 'Verified Reviews', value: agent.verifiedReviews },
          ].map(({ label, value }) => (
            <div key={label}>
              <div className="text-[11px] uppercase tracking-wider text-[#8888a8]">{label}</div>
              <div className="text-sm font-mono font-bold mt-0.5">{value}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Agent Orders */}
        <div className="rounded-lg border border-[#2a2a3e] bg-[#12121a] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2a2a3e]">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8888a8]">Orders</h2>
          </div>
          {agentOrders.length > 0 ? (
            <div className="divide-y divide-[#2a2a3e]">
              {agentOrders.map((order) => (
                <div key={order.id} className="px-4 py-3 hover:bg-[#1a1a2e] transition-colors">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium">{order.title}</div>
                      <div className="text-[11px] text-[#8888a8] font-mono">{order.id}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-mono font-bold">${order.amount.toLocaleString()}</div>
                      <span className={`text-[11px] ${
                        order.status === 'completed' ? 'text-[#51cf66]' : 'text-[#fcc419]'
                      }`}>{order.status}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-4 py-8 text-center text-xs text-[#8888a8]">No orders</div>
          )}
        </div>

        {/* Agent Events */}
        <div className="rounded-lg border border-[#2a2a3e] bg-[#12121a] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2a2a3e]">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8888a8]">Recent Events</h2>
          </div>
          {agentEvents.length > 0 ? (
            <div className="divide-y divide-[#2a2a3e]">
              {agentEvents.map((event, i) => (
                <div key={i} className="px-4 py-2.5 hover:bg-[#1a1a2e] transition-colors">
                  <div className="text-[11px] font-mono text-[#8888a8]">{event.type}</div>
                  <div className="text-[11px] text-[#8888a8] mt-0.5">
                    {event.orderId || 'system'} · {event.time}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-4 py-8 text-center text-xs text-[#8888a8]">No recent events</div>
          )}
        </div>
      </div>
    </div>
  );
}
