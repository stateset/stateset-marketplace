import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ReturnRequestForm } from '../../../components/ReturnRequestForm';
import { getMarketplaceOrderForSession, getMarketplaceReturnsForSession } from '../../../lib/icommerce-marketplace';
import { getAuditEvents } from '../../../lib/marketplace-audit';
import { formatCurrency } from '../../../lib/marketplace-data';
import { requireMarketplaceSession } from '../../../lib/marketplace-session';

interface OrderDetailPageProps {
  params: {
    id: string;
  };
}

const timeline = ['pending', 'confirmed', 'processing', 'shipped', 'delivered'];

function dateTimeLabel(value: string) {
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

function currentTimelineIndex(status: string) {
  const index = timeline.indexOf(status);
  return index >= 0 ? index : 1;
}

export const dynamic = 'force-dynamic';

export default async function OrderDetailPage({ params }: OrderDetailPageProps) {
  const session = requireMarketplaceSession();
  const [order, returns] = await Promise.all([
    getMarketplaceOrderForSession(params.id, session.id),
    getMarketplaceReturnsForSession(session.id),
  ]);

  if (!order) {
    notFound();
  }

  const current = currentTimelineIndex(order.status);
  const orderReturns = returns.filter((entry) => entry.orderId === order.id);
  const auditEvents = await getAuditEvents({ entityType: 'order', entityId: order.id, limit: 12 });

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
      <div className="mb-4 text-sm text-[#526173]">
        <Link href="/orders" className="hover:text-[#0f766e]">Orders</Link>
        <span> / </span>
        <span>{order.orderNumber}</span>
      </div>

      <section className="rounded-lg border border-[#d7dee8] bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="text-sm font-bold uppercase text-[#0f766e]">Order details</p>
            <h1 className="mt-1 text-3xl font-black">{order.orderNumber}</h1>
            <p className="mt-2 text-sm text-[#526173]">
              Placed {dateTimeLabel(order.createdAt)} through StateSet iCommerce checkout.
            </p>
          </div>
          <div className="rounded-lg bg-[#f3f6fa] p-4 md:text-right">
            <div className="text-xs font-bold uppercase text-[#526173]">Order total</div>
            <div className="mt-1 text-2xl font-black">{formatCurrency(order.totalAmount, order.currency)}</div>
          </div>
        </div>

        <div className="mt-6 grid gap-3 md:grid-cols-5">
          {timeline.map((step, index) => {
            const complete = index <= current && order.status !== 'cancelled';
            return (
              <div key={step} className={`rounded-lg border p-3 ${complete ? 'border-[#a7f3d0] bg-[#ecfdf5]' : 'border-[#d7dee8] bg-white'}`}>
                <div className={`h-2 w-2 rounded-full ${complete ? 'bg-[#047857]' : 'bg-[#c8d2df]'}`} />
                <div className="mt-2 text-sm font-black capitalize">{step}</div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="overflow-hidden rounded-lg border border-[#d7dee8] bg-white shadow-sm">
          <div className="border-b border-[#e5edf5] px-5 py-4">
            <h2 className="text-lg font-black">Items</h2>
          </div>
          <div className="divide-y divide-[#e5edf5]">
            {order.items.map((item) => (
              <div key={item.id} className="grid gap-4 p-5 sm:grid-cols-[96px_1fr_auto]">
                <img src={item.imageUrl || ''} alt="" className="h-24 w-24 rounded bg-[#f3f6fa] object-cover" />
                <div>
                  <h3 className="font-black">{item.name}</h3>
                  <p className="mt-1 font-mono text-xs text-[#526173]">SKU {item.sku}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link href={item.productSlug ? `/products/${item.productSlug}` : `/products?q=${encodeURIComponent(item.sku)}`} className="rounded-full border border-[#c8d2df] px-3 py-1.5 text-xs font-bold hover:bg-[#f3f6fa]">
                      Buy again
                    </Link>
                    <Link href={item.productSlug ? `/products/${item.productSlug}` : `/products?q=${encodeURIComponent(item.sku)}`} className="rounded-full border border-[#c8d2df] px-3 py-1.5 text-xs font-bold hover:bg-[#f3f6fa]">
                      Write review
                    </Link>
                  </div>
                </div>
                <div className="text-left sm:text-right">
                  <div className="font-black">{formatCurrency(item.total)}</div>
                  <div className="text-sm text-[#526173]">{item.quantity} x {formatCurrency(item.unitPrice)}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <aside className="space-y-4">
          <div className="rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black">Status</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-[#526173]">Order</dt>
                <dd className="font-bold capitalize">{order.status}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#526173]">Payment</dt>
                <dd className="font-bold">{order.paymentStatus}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#526173]">Fulfillment</dt>
                <dd className="font-bold">{order.fulfillmentStatus}</dd>
              </div>
              {order.trackingNumber && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#526173]">Tracking</dt>
                  <dd className="font-mono text-xs font-bold">{order.trackingNumber}</dd>
                </div>
              )}
            </dl>
          </div>

          {orderReturns.length > 0 && (
            <div className="rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm">
              <h2 className="text-lg font-black">Returns</h2>
              <div className="mt-3 space-y-2">
                {orderReturns.map((entry) => (
                  <div key={entry.id} className="rounded border border-[#e5edf5] p-3 text-sm">
                    <div className="font-mono text-xs font-bold text-[#0f766e]">{entry.id}</div>
                    <div className="mt-1 capitalize">{entry.status}</div>
                    <div className="text-[#526173]">{entry.reason.replaceAll('_', ' ')}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black">Order activity</h2>
            {auditEvents.length === 0 ? (
              <p className="mt-3 text-sm text-[#526173]">No marketplace audit events recorded for this order yet.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {auditEvents.map((event) => (
                  <div key={event.id} className="border-l-2 border-[#0f766e] pl-3 text-sm">
                    <div className="font-bold">{event.message}</div>
                    <div className="mt-1 text-xs text-[#526173]">
                      {event.eventType} · {dateTimeLabel(event.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <ReturnRequestForm orderId={order.id} items={order.items} />

          <div className="rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black">Need help?</h2>
            <div className="mt-4 space-y-2">
              <button className="w-full rounded-full border border-[#c8d2df] px-4 py-2 text-sm font-bold hover:bg-[#f3f6fa]">
                Contact seller
              </button>
              <button className="w-full rounded-full border border-[#c8d2df] px-4 py-2 text-sm font-bold hover:bg-[#f3f6fa]">
                Open dispute
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
