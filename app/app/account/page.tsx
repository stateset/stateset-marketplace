import Link from 'next/link';
import { getBuyerOperationsSummary, getMarketplaceOrdersForSession } from '../../lib/icommerce-marketplace';
import { formatCurrency } from '../../lib/marketplace-data';
import { requireMarketplaceSession } from '../../lib/marketplace-session';

export const dynamic = 'force-dynamic';

function dateLabel(value: string) {
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    return 'Unknown date';
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}

export default async function AccountPage() {
  const session = requireMarketplaceSession();
  const [orders, summary] = await Promise.all([
    getMarketplaceOrdersForSession(session.id),
    getBuyerOperationsSummary(session.id),
  ]);
  const recentOrders = orders.slice(0, 4);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
      <section className="rounded-lg border border-[#d7dee8] bg-white p-6 shadow-sm">
        <p className="text-sm font-bold uppercase text-[#0f766e]">Buyer account</p>
        <h1 className="mt-2 text-3xl font-black">Your marketplace account</h1>
        <p className="mt-3 max-w-2xl text-[#526173]">
          A demo buyer workspace for orders created through StateSet iCommerce checkout.
        </p>
      </section>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Orders', orders.length.toLocaleString()],
          ['Open orders', summary.openOrders.toLocaleString()],
          ['Total spend', formatCurrency(summary.totalRevenue)],
          ['Saved lists', '0'],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-[#d7dee8] bg-white p-4 shadow-sm">
            <div className="text-xs font-bold uppercase text-[#526173]">{label}</div>
            <div className="mt-1 text-2xl font-black">{value}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="overflow-hidden rounded-lg border border-[#d7dee8] bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-[#e5edf5] px-5 py-4">
            <div>
              <h2 className="text-lg font-black">Recent orders</h2>
              <p className="text-sm text-[#526173]">Orders are read directly from the iCommerce embedded engine.</p>
            </div>
            <Link href="/orders" className="text-sm font-bold text-[#0f766e] hover:underline">
              View all
            </Link>
          </div>

          {recentOrders.length === 0 ? (
            <div className="p-8 text-center">
              <h3 className="text-xl font-black">No orders yet</h3>
              <p className="mt-2 text-[#526173]">Start shopping to create your first iCommerce order.</p>
              <Link href="/products" className="mt-5 inline-flex rounded-full bg-[#ffcf33] px-5 py-3 text-sm font-bold text-[#17202a] hover:bg-[#f6bd16]">
                Shop products
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[#e5edf5]">
              {recentOrders.map((order) => (
                <Link key={order.id} href={`/orders/${order.id}`} className="grid gap-4 p-5 hover:bg-[#f8fafc] md:grid-cols-[1fr_auto]">
                  <div>
                    <div className="font-mono text-xs font-bold text-[#0f766e]">{order.orderNumber}</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {order.items.slice(0, 3).map((item) => (
                        <span key={item.id} className="rounded bg-[#f3f6fa] px-2 py-1 text-xs font-semibold">
                          {item.quantity} x {item.name}
                        </span>
                      ))}
                    </div>
                    <div className="mt-2 text-sm text-[#526173]">Placed {dateLabel(order.createdAt)}</div>
                  </div>
                  <div className="text-left md:text-right">
                    <div className="text-lg font-black">{formatCurrency(order.totalAmount, order.currency)}</div>
                    <div className="text-sm capitalize text-[#526173]">{order.status}</div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <aside className="space-y-4">
          <Link href="/account/saved" className="block rounded-lg border border-[#d7dee8] bg-white p-4 shadow-sm hover:border-[#0f766e]">
            <h3 className="font-black">Saved items</h3>
            <p className="mt-1 text-sm text-[#526173]">Review saved products and move them back to cart.</p>
          </Link>
          {[
            ['Addresses', 'Manage shipping destinations for future checkout.'],
            ['Payments', 'Simulated USDC is enabled for this demo marketplace.'],
            ['Returns', 'Return requests are attached to iCommerce order items.'],
            ['Security', 'Wallet, agent approval, and passkey controls fit here.'],
          ].map(([title, copy]) => (
            <div key={title} className="rounded-lg border border-[#d7dee8] bg-white p-4 shadow-sm">
              <h3 className="font-black">{title}</h3>
              <p className="mt-1 text-sm text-[#526173]">{copy}</p>
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}
