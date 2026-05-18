import { agents } from '../../lib/mock-data';
import Link from 'next/link';

function TypeBadge({ type }: { type: string }) {
  const colors: Record<string, string> = {
    buyer: 'bg-[#5c7cfa]/10 text-[#5c7cfa] border-[#5c7cfa]/20',
    seller: 'bg-[#51cf66]/10 text-[#51cf66] border-[#51cf66]/20',
    fulfillment: 'bg-[#fcc419]/10 text-[#fcc419] border-[#fcc419]/20',
    arbitration: 'bg-[#748ffc]/10 text-[#748ffc] border-[#748ffc]/20',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${colors[type]}`}>
      {type}
    </span>
  );
}

function ReputationBar({ rating, max = 5 }: { rating: number; max?: number }) {
  const pct = (rating / max) * 100;
  const color = rating >= 4.5 ? '#51cf66' : rating >= 3.5 ? '#fcc419' : '#ff6b6b';
  return (
    <div className="flex items-center gap-2">
      <div className="w-16 h-1.5 bg-[#2a2a3e] rounded-full overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
      <span className="text-xs font-mono">{rating}</span>
    </div>
  );
}

export default function AgentsPage() {
  const buyerAgents = agents.filter(a => a.type === 'buyer');
  const sellerAgents = agents.filter(a => a.type === 'seller');
  const infraAgents = agents.filter(a => a.type === 'fulfillment' || a.type === 'arbitration');

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Agents</h1>
        <p className="text-xs text-[#8888a8] mt-1">Autonomous agents operating on the marketplace</p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-lg border border-[#2a2a3e] bg-[#12121a] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#8888a8]">Total Agents</div>
          <div className="text-2xl font-bold mt-1">{agents.length}</div>
        </div>
        <div className="rounded-lg border border-[#2a2a3e] bg-[#12121a] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#8888a8]">Active Now</div>
          <div className="text-2xl font-bold mt-1 text-[#51cf66]">{agents.filter(a => a.status === 'active' || a.status === 'negotiating').length}</div>
        </div>
        <div className="rounded-lg border border-[#2a2a3e] bg-[#12121a] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#8888a8]">Total Orders</div>
          <div className="text-2xl font-bold mt-1">{agents.reduce((s, a) => s + a.orders, 0)}</div>
        </div>
        <div className="rounded-lg border border-[#2a2a3e] bg-[#12121a] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#8888a8]">Total VES Events</div>
          <div className="text-2xl font-bold mt-1 text-[#5c7cfa]">{agents.reduce((s, a) => s + a.events, 0).toLocaleString()}</div>
        </div>
      </div>

      {/* Agent Groups */}
      {[
        { title: 'Buyer Agents', agents: buyerAgents },
        { title: 'Seller Agents', agents: sellerAgents },
        { title: 'Infrastructure Agents', agents: infraAgents },
      ].map(({ title, agents: groupAgents }) => (
        <div key={title}>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8888a8] mb-3">{title}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {groupAgents.map((agent) => (
              <Link
                key={agent.id}
                href={`/agents/${agent.id}`}
                className="rounded-lg border border-[#2a2a3e] bg-[#12121a] p-4 hover:border-[#5c7cfa]/40 transition-all hover:translate-y-[-1px]"
              >
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <div className="text-sm font-semibold">{agent.name}</div>
                    <div className="text-[11px] font-mono text-[#8888a8] mt-0.5">{agent.id}</div>
                  </div>
                  <TypeBadge type={agent.type} />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#8888a8]">Status</span>
                    <div className="flex items-center gap-1.5">
                      <div className={`h-1.5 w-1.5 rounded-full ${
                        agent.status === 'active' ? 'bg-[#51cf66] animate-pulse' :
                        agent.status === 'negotiating' ? 'bg-[#fcc419] animate-pulse' :
                        'bg-[#8888a8]'
                      }`} />
                      <span className="text-[11px] font-medium">{agent.status}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#8888a8]">Reputation</span>
                    <ReputationBar rating={agent.reputation} />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#8888a8]">Orders</span>
                    <span className="text-xs font-mono">{agent.orders}</span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#8888a8]">VES Events</span>
                    <span className="text-xs font-mono">{agent.events}</span>
                  </div>

                  {agent.verifiedReviews > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-[#8888a8]">Verified Reviews</span>
                      <span className="text-xs font-mono text-[#51cf66]">{agent.verifiedReviews}</span>
                    </div>
                  )}
                </div>

                <div className="mt-3 pt-2 border-t border-[#2a2a3e]">
                  <span className="text-[11px] text-[#8888a8]">Last active: {agent.lastActive}</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
