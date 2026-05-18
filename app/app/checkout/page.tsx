'use client';

import { FormEvent, Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useCart } from '../../hooks/useCart';
import { marketplaceJsonHeaders } from '../../lib/client-security';
import { formatCurrency } from '../../lib/marketplace-data';

function CheckoutContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const checkoutCartId = searchParams.get('cartId');
  const { cart, clearCart, loadCart } = useCart();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (checkoutCartId) {
      void loadCart(checkoutCartId);
    }
  }, [checkoutCartId, loadCart]);

  async function submitCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cart) {
      return;
    }

    const formData = new FormData(event.currentTarget);
    setIsSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: marketplaceJsonHeaders(),
        body: JSON.stringify({
          cartId: cart.id,
          email: formData.get('email'),
          fullName: formData.get('fullName'),
          line1: formData.get('line1'),
          city: formData.get('city'),
          state: formData.get('state'),
          postalCode: formData.get('postalCode'),
          country: 'US',
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Checkout failed');
      }

      clearCart();
      router.push(`/checkout/confirmation?orderId=${encodeURIComponent(data.orderId || data.id)}`);
    } catch (checkoutError) {
      setError(checkoutError instanceof Error ? checkoutError.message : 'Checkout failed');
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 lg:px-6">
        <div className="rounded-lg border border-[#d7dee8] bg-white p-8 shadow-sm">
          <h1 className="text-3xl font-black">Checkout</h1>
          <p className="mt-3 text-[#526173]">Your cart is empty.</p>
          <Link href="/products" className="mt-6 inline-flex rounded-full bg-[#ffcf33] px-5 py-3 text-sm font-bold text-[#17202a] hover:bg-[#f6bd16]">
            Continue shopping
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
      <h1 className="text-3xl font-black">Checkout</h1>
      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_380px]">
        <form onSubmit={submitCheckout} className="rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm">
          <h2 className="text-xl font-black">Shipping and payment</h2>
          <p className="mt-2 text-sm text-[#526173]">
            This checkout creates a server-side simulated USDC authorization before completing the iCommerce cart.
          </p>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="text-sm font-bold">Full name</span>
              <input name="fullName" required className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 outline-none focus:border-[#0f766e]" />
            </label>
            <label className="block">
              <span className="text-sm font-bold">Email</span>
              <input name="email" type="email" required className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 outline-none focus:border-[#0f766e]" />
            </label>
            <label className="block md:col-span-2">
              <span className="text-sm font-bold">Address</span>
              <input name="line1" required placeholder="Street address" className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 outline-none focus:border-[#0f766e]" />
            </label>
            <label className="block">
              <span className="text-sm font-bold">City</span>
              <input name="city" required className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 outline-none focus:border-[#0f766e]" />
            </label>
            <label className="block">
              <span className="text-sm font-bold">State</span>
              <input name="state" required maxLength={2} placeholder="CA" className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 uppercase outline-none focus:border-[#0f766e]" />
            </label>
            <label className="block">
              <span className="text-sm font-bold">Postal code</span>
              <input name="postalCode" required className="mt-1 w-full rounded border border-[#c8d2df] px-3 py-2 outline-none focus:border-[#0f766e]" />
            </label>
            <label className="block">
              <span className="text-sm font-bold">Payment method</span>
              <input value="Simulated USDC authorization" readOnly className="mt-1 w-full rounded border border-[#c8d2df] bg-[#f3f6fa] px-3 py-2 text-[#526173]" />
            </label>
          </div>

          {error && <div className="mt-5 rounded border border-[#fecaca] bg-[#fef2f2] p-3 text-sm text-[#b91c1c]">{error}</div>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-6 rounded-full bg-[#ffcf33] px-6 py-3 text-sm font-bold text-[#17202a] hover:bg-[#f6bd16] disabled:cursor-wait disabled:opacity-70"
          >
            {isSubmitting ? 'Completing checkout...' : 'Place order'}
          </button>
        </form>

        <aside className="h-fit rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm">
          <h2 className="text-xl font-black">Order Summary</h2>
          <div className="mt-4 space-y-4">
            {cart.items.map((item) => (
              <div key={item.id} className="flex gap-3">
                <img src={item.imageUrl || ''} alt="" className="h-16 w-16 rounded bg-[#f3f6fa] object-cover" />
                <div className="flex-1">
                  <div className="line-clamp-2 text-sm font-bold">{item.name}</div>
                  <div className="text-xs text-[#526173]">Qty {item.quantity}</div>
                </div>
                <div className="text-sm font-bold">{formatCurrency(item.total)}</div>
              </div>
            ))}
          </div>
          <div className="mt-5 border-t border-[#e5edf5] pt-4 text-sm">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{formatCurrency(cart.subtotal)}</span>
            </div>
            <div className="mt-2 flex justify-between text-[#526173]">
              <span>Shipping</span>
              <span>Free</span>
            </div>
            <div className="mt-3 flex justify-between text-lg font-black">
              <span>Total</span>
              <span>{formatCurrency(cart.grandTotal)}</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-10 lg:px-6">
          <h1 className="text-3xl font-black">Checkout</h1>
          <p className="mt-4 text-[#526173]">Preparing checkout...</p>
        </div>
      }
    >
      <CheckoutContent />
    </Suspense>
  );
}
