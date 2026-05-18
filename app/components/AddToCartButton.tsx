'use client';

import { useState } from 'react';
import { useCart } from '../hooks/useCart';

interface AddToCartButtonProps {
  productId: string;
  sku: string;
  name: string;
  imageUrl?: string;
  unitPrice: number;
  compact?: boolean;
}

export function AddToCartButton({
  productId,
  sku,
  name,
  imageUrl,
  unitPrice,
  compact = false,
}: AddToCartButtonProps) {
  const { addItem } = useCart();
  const [state, setState] = useState<'idle' | 'adding' | 'added'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function handleAdd() {
    setState('adding');
    setError(null);
    try {
      await addItem({ productId, sku, name, imageUrl, unitPrice, quantity: 1 });
      setState('added');
      window.setTimeout(() => setState('idle'), 1600);
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : 'Could not add item');
      setState('idle');
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleAdd}
        disabled={state === 'adding'}
        className={`rounded-full bg-[#ffcf33] text-[#111827] font-semibold shadow-sm transition hover:bg-[#f6bd16] disabled:cursor-wait disabled:opacity-70 ${
          compact ? 'px-3 py-1.5 text-xs' : 'w-full px-5 py-3 text-sm'
        }`}
      >
        {state === 'adding' ? 'Adding...' : state === 'added' ? 'Added' : 'Add to Cart'}
      </button>
      {error && !compact && <div className="mt-2 text-xs font-semibold text-[#b91c1c]">{error}</div>}
    </div>
  );
}
