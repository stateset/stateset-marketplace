'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { marketplaceJsonHeaders } from '../lib/client-security';

export function SellerListingForm() {
  const router = useRouter();
  const [status, setStatus] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submitListing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setIsSubmitting(true);
    setStatus(null);

    try {
      const response = await fetch('/api/seller/listings', {
        method: 'POST',
        headers: marketplaceJsonHeaders(),
        body: JSON.stringify({
          title: formData.get('title'),
          sku: formData.get('sku'),
          price: Number(formData.get('price')),
          description: formData.get('description'),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to create listing');
      }
      setStatus(`Created iCommerce product ${data.product.slug || data.product.id}`);
      event.currentTarget.reset();
      router.refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Failed to create listing');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={submitListing} className="rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm">
      <h2 className="text-xl font-black">Create listing</h2>
      <div className="mt-4 space-y-4">
        <label className="block">
          <span className="text-sm font-bold">Product title</span>
          <input name="title" required placeholder="Industrial scanner kit" className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 outline-none focus:border-[#0f766e]" />
        </label>
        <label className="block">
          <span className="text-sm font-bold">SKU</span>
          <input name="sku" required placeholder="SELLER-SKU-001" className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 uppercase outline-none focus:border-[#0f766e]" />
        </label>
        <label className="block">
          <span className="text-sm font-bold">Price</span>
          <input name="price" required min="1" step="0.01" type="number" placeholder="199.00" className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 outline-none focus:border-[#0f766e]" />
        </label>
        <label className="block">
          <span className="text-sm font-bold">Description</span>
          <textarea name="description" rows={4} className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 outline-none focus:border-[#0f766e]" />
        </label>
      </div>
      {status && <div className="mt-4 rounded bg-[#f3f6fa] p-3 text-sm text-[#243142]">{status}</div>}
      <button
        type="submit"
        disabled={isSubmitting}
        className="mt-5 rounded-full bg-[#ffcf33] px-5 py-3 text-sm font-bold text-[#17202a] hover:bg-[#f6bd16] disabled:cursor-wait disabled:opacity-70"
      >
        {isSubmitting ? 'Creating...' : 'Create product'}
      </button>
    </form>
  );
}
