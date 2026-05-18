'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useCart } from '../hooks/useCart';

interface BuyNowButtonProps {
  productId: string;
  sku: string;
  name: string;
  imageUrl?: string;
  unitPrice: number;
}

export function BuyNowButton({ productId, sku, name, imageUrl, unitPrice }: BuyNowButtonProps) {
  const router = useRouter();
  const { addItem } = useCart();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function buyNow() {
    setIsLoading(true);
    setError(null);
    try {
      const cart = await addItem(
        { productId, sku, name, imageUrl, unitPrice, quantity: 1 },
        { mode: 'buy_now', replace: true },
      );
      router.push(`/checkout?cartId=${encodeURIComponent(cart.id)}`);
    } catch (buyNowError) {
      setError(buyNowError instanceof Error ? buyNowError.message : 'Could not start checkout');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={buyNow}
        disabled={isLoading}
        className="mt-3 w-full rounded-full border border-[#d7a400] bg-[#ffd966] px-5 py-3 text-sm font-semibold text-[#111827] hover:bg-[#ffd24d] disabled:cursor-wait disabled:opacity-70"
      >
        {isLoading ? 'Preparing checkout...' : 'Buy Now'}
      </button>
      {error && <div className="mt-2 text-xs font-semibold text-[#b91c1c]">{error}</div>}
    </div>
  );
}
