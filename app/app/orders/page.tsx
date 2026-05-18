import Link from 'next/link';
import { getBuyerOperationsSummary, getMarketplaceOrdersForSession } from '../../lib/icommerce-marketplace';
import { formatCurrency } from '../../lib/marketplace-data';
import { requireMarketplaceSession } from '../../lib/marketplace-session';

export const dynamic = 'force-dynamic';

const statusColors: Record<string, string> = {
  pending: 'bg-[#fff7ed] text-[#c2410c] border-[#fed7aa]',
  confirmed: 'bg-[#ecfeff] text-[#0e7490] border-[#a5f3fc]',
  processing: 'bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe]',
  shipped: 'bg-[#f0fdf4] text-[#15803d] border-[#bbf7d0]',
  delivered: 'bg-[#ecfdf5] text-[#047857] border-[#a7f3d0]',
  cancelled: 'bg-[#fef2f2] text-[#b91c1c] border-[#fecaca]',
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${statusColors[status] || 'bg-[#f3f6fa] text-[#526173] border-[#d7dee8]'}`}>
      {status.replaceAll('_', ' ')}
    </span>
  );
}

function dateLabel(value: string) {
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    return 'Unknown';
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed);
}

export default async function OrdersPage() {
  const session = requireMarketplaceSession();
  const [orders, summary] = await Promise.all([
    getMarketplaceOrdersForSession(session.id),
    getBuyerOperationsSummary(session.id),
  ]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-sm font-bold uppercase text-[#0f766e]">Operations</p>
          <h1 className="mt-1 text-3xl font-black">Orders</h1>
          <p className="mt-2 text-sm text-[#526173]">
            Your checkout records from the local StateSet iCommerce embedded engine.
          </p>
        </div>
        <Link href="/products" className="rounded-full bg-[#ffcf33] px-5 py-3 text-sm font-bold text-[#17202a] hover:bg-[#f6bd16]">
          Create another order
        </Link>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Total orders', orders.length.toLocaleString()],
          ['Open orders', summary.openOrders.toLocaleString()],
          ['Revenue', formatCurrency(summary.totalRevenue)],
          ['Saved returns', 'Session scoped'],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-[#d7dee8] bg-white p-4 shadow-sm">
            <div className="text-xs font-bold uppercase text-[#526173]">{label}</div>
            <div className="mt-1 text-2xl font-black">{value}</div>
          </div>
        ))}
      </div>

      <section className="mt-6 overflow-hidden rounded-lg border border-[#d7dee8] bg-white shadow-sm">
        <div className="border-b border-[#e5edf5] px-5 py-4">
          <h2 className="text-lg font-black">Recent iCommerce orders</h2>
        </div>

        {orders.length === 0 ? (
          <div className="p-8 text-center">
            <h3 className="text-xl font-black">No orders yet</h3>
            <p className="mt-2 text-[#526173]">Place an order from the storefront and it will appear here.</p>
            <Link href="/products" className="mt-5 inline-flex rounded-full bg-[#ffcf33] px-5 py-3 text-sm font-bold text-[#17202a] hover:bg-[#f6bd16]">
              Shop products
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-[#f3f6fa] text-xs uppercase text-[#526173]">
                <tr>
                  {['Order', 'Items', 'Customer', 'Total', 'Status', 'Payment', 'Fulfillment'].map((heading) => (
                    <th key={heading} className="px-5 py-3 text-left font-black">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5edf5]">
                {orders.map((order) => (
                  <tr key={order.id} className="hover:bg-[#f8fafc]">
                    <td className="px-5 py-4">
                      <Link href={`/orders/${order.id}`} className="font-mono text-xs font-bold text-[#0f766e] hover:underline">
                        {order.orderNumber}
                      </Link>
                      <div className="mt-1 text-xs text-[#526173]">{dateLabel(order.createdAt)}</div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="space-y-2">
                        {order.items.map((item) => (
                          <div key={item.id} className="flex items-center gap-2">
                            <img src={item.imageUrl || ''} alt="" className="h-9 w-9 rounded bg-[#f3f6fa] object-cover" />
                            <div>
                              <div className="line-clamp-1 max-w-[260px] font-bold">{item.name}</div>
                              <div className="text-xs text-[#526173]">{item.quantity} x {formatCurrency(item.unitPrice)}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="font-mono text-xs">{order.customerId}</div>
                    </td>
                    <td className="px-5 py-4 font-black">{formatCurrency(order.totalAmount, order.currency)}</td>
                    <td className="px-5 py-4"><StatusBadge status={order.status} /></td>
                    <td className="px-5 py-4 text-[#526173]">{order.paymentStatus}</td>
                    <td className="px-5 py-4 text-[#526173]">
                      {order.fulfillmentStatus}
                      {order.trackingNumber && <div className="font-mono text-xs">{order.trackingNumber}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
