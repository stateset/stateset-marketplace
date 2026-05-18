'use client';

import { FormEvent, useState } from 'react';
import { marketplaceJsonHeaders } from '../lib/client-security';

interface SellerInventoryAdjusterProps {
  sku: string;
  stock: number;
}

export function SellerInventoryAdjuster({ sku, stock }: SellerInventoryAdjusterProps) {
  const [currentStock, setCurrentStock] = useState(stock);
  const [status, setStatus] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function adjust(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const quantity = Number(formData.get('quantity'));
    const reason = String(formData.get('reason') || 'seller adjustment');
    setIsSubmitting(true);
    setStatus(null);

    try {
      const response = await fetch('/api/seller/inventory', {
        method: 'POST',
        headers: marketplaceJsonHeaders(),
        body: JSON.stringify({ sku, quantity, reason }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to adjust inventory');
      }

      setCurrentStock(data.stock?.totalAvailable ?? currentStock + quantity);
      setStatus('Updated');
      event.currentTarget.reset();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Failed');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={adjust} className="mt-3 rounded border border-[#e5edf5] bg-[#f8fafc] p-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-bold uppercase text-[#526173]">Stock</span>
        <span className={currentStock <= 10 ? 'text-sm font-black text-[#c2410c]' : 'text-sm font-black text-[#047857]'}>
          {currentStock}
        </span>
      </div>
      <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
        <input
          name="quantity"
          type="number"
          required
          placeholder="+10 or -1"
          className="min-w-0 rounded border border-[#c8d2df] px-2 py-1.5 text-xs outline-none focus:border-[#0f766e]"
        />
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded bg-[#17202a] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#22313f] disabled:cursor-wait disabled:opacity-70"
        >
          Adjust
        </button>
      </div>
      <input name="reason" type="hidden" value="seller center adjustment" />
      {status && <div className="mt-2 text-xs text-[#526173]">{status}</div>}
    </form>
  );
}
