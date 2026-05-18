'use client';

import { FormEvent, useState } from 'react';
import { marketplaceJsonHeaders } from '../lib/client-security';

interface ReturnRequestFormProps {
  orderId: string;
  items: Array<{
    id: string;
    sku: string;
    name: string;
    quantity: number;
  }>;
}

export function ReturnRequestForm({ orderId, items }: ReturnRequestFormProps) {
  const [status, setStatus] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submitReturn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setIsSubmitting(true);
    setStatus(null);

    try {
      const response = await fetch(`/api/orders/${orderId}/returns`, {
        method: 'POST',
        headers: marketplaceJsonHeaders(),
        body: JSON.stringify({
          orderItemId: formData.get('orderItemId'),
          quantity: Number(formData.get('quantity')),
          reason: formData.get('reason'),
          reasonDetails: formData.get('reasonDetails'),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to create return request');
      }

      setStatus(`Return request ${data.return.id} created.`);
      event.currentTarget.reset();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Failed to create return request');
    } finally {
      setIsSubmitting(false);
    }
  }

  if (items.length === 0) {
    return null;
  }

  return (
    <form onSubmit={submitReturn} className="rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm">
      <h2 className="text-lg font-black">Start a return</h2>
      <div className="mt-4 space-y-3">
        <label className="block">
          <span className="text-sm font-bold">Item</span>
          <select name="orderItemId" required className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 text-sm outline-none focus:border-[#0f766e]">
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-bold">Quantity</span>
          <input name="quantity" type="number" min="1" defaultValue="1" required className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 text-sm outline-none focus:border-[#0f766e]" />
        </label>
        <label className="block">
          <span className="text-sm font-bold">Reason</span>
          <select name="reason" required className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 text-sm outline-none focus:border-[#0f766e]">
            <option value="wrong_item">Wrong item</option>
            <option value="defective">Defective or damaged</option>
            <option value="not_as_described">Not as described</option>
            <option value="changed_mind">Changed mind</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-bold">Details</span>
          <textarea name="reasonDetails" rows={3} className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 text-sm outline-none focus:border-[#0f766e]" />
        </label>
      </div>
      {status && <div className="mt-4 rounded bg-[#f3f6fa] p-3 text-sm text-[#243142]">{status}</div>}
      <button
        type="submit"
        disabled={isSubmitting}
        className="mt-5 w-full rounded-full bg-[#ffcf33] px-4 py-2 text-sm font-bold text-[#17202a] hover:bg-[#f6bd16] disabled:cursor-wait disabled:opacity-70"
      >
        {isSubmitting ? 'Creating...' : 'Create return request'}
      </button>
    </form>
  );
}
