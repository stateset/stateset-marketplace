'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { marketplaceJsonHeaders } from '../lib/client-security';
import { formatCurrency } from '../lib/marketplace-data';

interface SellerFulfillmentQueueProps {
  orders: Array<{
    id: string;
    orderNumber: string;
    status: string;
    fulfillmentStatus: string;
    trackingNumber?: string;
    currency: string;
    totalAmount: number;
    items: Array<{
      id: string;
      sku: string;
      name: string;
      quantity: number;
      total: number;
    }>;
  }>;
}

function nextPrimaryAction(status: string) {
  if (status === 'pending') return { action: 'confirm', label: 'Confirm' };
  if (status === 'confirmed') return { action: 'process', label: 'Start processing' };
  if (status === 'shipped') return { action: 'deliver', label: 'Mark delivered' };
  return null;
}

export function SellerFulfillmentQueue({ orders }: SellerFulfillmentQueueProps) {
  const router = useRouter();
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  async function updateFulfillment(orderId: string, action: string, trackingNumber?: string) {
    setActiveOrderId(orderId);
    setStatus(null);
    try {
      const response = await fetch(`/api/seller/orders/${orderId}/fulfillment`, {
        method: 'POST',
        headers: marketplaceJsonHeaders(),
        body: JSON.stringify({ action, trackingNumber }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update fulfillment');
      }
      setStatus(`Updated ${data.order.orderNumber}.`);
      router.refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Failed to update fulfillment');
    } finally {
      setActiveOrderId(null);
    }
  }

  async function shipOrder(event: FormEvent<HTMLFormElement>, orderId: string) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    await updateFulfillment(orderId, 'ship', String(formData.get('trackingNumber') || ''));
  }

  return (
    <section className="overflow-hidden rounded-lg border border-[#d7dee8] bg-white shadow-sm">
      <div className="border-b border-[#e5edf5] px-5 py-4">
        <h2 className="text-lg font-black">Fulfillment queue</h2>
        <p className="text-sm text-[#526173]">Seller-owned order items with iCommerce status controls.</p>
      </div>

      {orders.length === 0 ? (
        <div className="p-6 text-sm text-[#526173]">
          Orders containing your seller-owned SKUs will appear here after checkout.
        </div>
      ) : (
        <div className="divide-y divide-[#e5edf5]">
          {orders.slice(0, 8).map((order) => {
            const primaryAction = nextPrimaryAction(order.status);
            const orderTotal = order.items.reduce((sum, item) => sum + item.total, 0);
            return (
              <div key={order.id} className="p-5">
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div>
                    <div className="font-mono text-xs font-bold text-[#0f766e]">{order.orderNumber}</div>
                    <div className="mt-1 text-sm text-[#526173]">
                      {order.items.length} seller item{order.items.length === 1 ? '' : 's'} · {formatCurrency(orderTotal, order.currency)}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-full border border-[#d7dee8] bg-[#f3f6fa] px-2.5 py-1 text-xs font-bold capitalize">
                      {order.status}
                    </span>
                    <span className="rounded-full border border-[#d7dee8] bg-white px-2.5 py-1 text-xs font-bold">
                      {order.fulfillmentStatus}
                    </span>
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  {order.items.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-3 rounded border border-[#e5edf5] p-3 text-sm">
                      <div>
                        <div className="font-bold">{item.name}</div>
                        <div className="font-mono text-xs text-[#526173]">{item.sku}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold">Qty {item.quantity}</div>
                        <div className="text-xs text-[#526173]">{formatCurrency(item.total, order.currency)}</div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  {order.status === 'processing' ? (
                    <form onSubmit={(event) => shipOrder(event, order.id)} className="flex min-w-0 flex-1 gap-2">
                      <input
                        name="trackingNumber"
                        required
                        placeholder="Tracking number"
                        className="min-w-0 flex-1 rounded border border-[#c8d2df] px-3 py-2 text-sm outline-none focus:border-[#0f766e]"
                      />
                      <button
                        type="submit"
                        disabled={activeOrderId === order.id}
                        className="rounded bg-[#17202a] px-4 py-2 text-sm font-bold text-white hover:bg-[#22313f] disabled:cursor-wait disabled:opacity-70"
                      >
                        Ship
                      </button>
                    </form>
                  ) : primaryAction ? (
                    <button
                      type="button"
                      disabled={activeOrderId === order.id}
                      onClick={() => updateFulfillment(order.id, primaryAction.action)}
                      className="rounded bg-[#17202a] px-4 py-2 text-sm font-bold text-white hover:bg-[#22313f] disabled:cursor-wait disabled:opacity-70"
                    >
                      {primaryAction.label}
                    </button>
                  ) : (
                    <span className="text-sm font-semibold text-[#526173]">
                      {order.trackingNumber ? `Tracking ${order.trackingNumber}` : 'No action available'}
                    </span>
                  )}

                  {!['cancelled', 'delivered', 'shipped'].includes(order.status) && (
                    <button
                      type="button"
                      disabled={activeOrderId === order.id}
                      onClick={() => updateFulfillment(order.id, 'cancel')}
                      className="rounded border border-[#fecaca] px-4 py-2 text-sm font-bold text-[#b91c1c] hover:bg-[#fef2f2] disabled:cursor-wait disabled:opacity-70"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {status && <div className="border-t border-[#e5edf5] bg-[#f8fafc] px-5 py-3 text-sm text-[#526173]">{status}</div>}
    </section>
  );
}
