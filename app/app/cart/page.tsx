'use client';

import Link from 'next/link';
import { useCart } from '../../hooks/useCart';
import { formatCurrency } from '../../lib/marketplace-data';

export default function CartPage() {
  const { cart, isLoading, updateQuantity, removeItem, clearCart } = useCart();

  if (isLoading && !cart) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 lg:px-6">
        <h1 className="text-3xl font-black">Shopping Cart</h1>
        <p className="mt-4 text-[#526173]">Loading cart from iCommerce...</p>
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 lg:px-6">
        <div className="rounded-lg border border-[#d7dee8] bg-white p-8 shadow-sm">
          <h1 className="text-3xl font-black">Your cart is empty</h1>
          <p className="mt-3 text-[#526173]">Add compute, infrastructure, or supply-chain products to start an iCommerce checkout.</p>
          <Link href="/products" className="mt-6 inline-flex rounded-full bg-[#ffcf33] px-5 py-3 text-sm font-bold text-[#17202a] hover:bg-[#f6bd16]">
            Continue shopping
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
      <h1 className="text-3xl font-black">Shopping Cart</h1>
      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="rounded-lg border border-[#d7dee8] bg-white shadow-sm">
          <div className="border-b border-[#e5edf5] px-5 py-4 text-sm text-[#526173]">
            Cart {cart.cartNumber ? <span className="font-mono">{cart.cartNumber}</span> : null}
          </div>
          <div className="divide-y divide-[#e5edf5]">
            {cart.items.map((item) => (
              <div key={item.id} className="grid gap-4 p-5 sm:grid-cols-[120px_1fr_auto]">
                <img
                  src={item.imageUrl || 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=400&q=80'}
                  alt=""
                  className="h-28 w-28 rounded bg-[#f3f6fa] object-cover"
                />
                <div>
                  <h2 className="font-bold text-[#111827]">{item.name}</h2>
                  <p className="mt-1 text-xs font-mono text-[#526173]">SKU {item.sku}</p>
                  <p className="mt-2 text-sm text-[#047857]">In stock and ready for iCommerce checkout</p>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <div className="flex items-center rounded-full border border-[#c8d2df]">
                      <button
                        type="button"
                        className="px-3 py-1.5 text-lg leading-none"
                        onClick={() => updateQuantity(item.id, item.quantity - 1)}
                        aria-label={`Decrease ${item.name} quantity`}
                      >
                        -
                      </button>
                      <span className="min-w-8 text-center text-sm font-bold">{item.quantity}</span>
                      <button
                        type="button"
                        className="px-3 py-1.5 text-lg leading-none"
                        onClick={() => updateQuantity(item.id, item.quantity + 1)}
                        aria-label={`Increase ${item.name} quantity`}
                      >
                        +
                      </button>
                    </div>
                    <button type="button" onClick={() => removeItem(item.id)} className="text-sm font-semibold text-[#0f766e] hover:underline">
                      Remove
                    </button>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-lg font-black">{formatCurrency(item.total)}</div>
                  <div className="text-xs text-[#526173]">{formatCurrency(item.unitPrice)} each</div>
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-[#e5edf5] px-5 py-4">
            <button type="button" onClick={clearCart} className="text-sm font-semibold text-[#526173] hover:text-[#111827]">
              Clear local cart
            </button>
            <div className="text-right text-lg font-black">
              Subtotal: {formatCurrency(cart.subtotal)}
            </div>
          </div>
        </section>

        <aside className="h-fit rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm">
          <h2 className="text-xl font-black">Order Summary</h2>
          <div className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between">
              <span>Items ({cart.itemCount})</span>
              <span>{formatCurrency(cart.subtotal)}</span>
            </div>
            <div className="flex justify-between text-[#526173]">
              <span>Shipping</span>
              <span>{cart.shippingAmount ? formatCurrency(cart.shippingAmount) : 'Free'}</span>
            </div>
            <div className="flex justify-between text-[#526173]">
              <span>Tax</span>
              <span>{formatCurrency(cart.taxAmount)}</span>
            </div>
            <div className="border-t border-[#e5edf5] pt-3 text-lg font-black">
              <div className="flex justify-between">
                <span>Total</span>
                <span>{formatCurrency(cart.grandTotal)}</span>
              </div>
            </div>
          </div>
          <Link href="/checkout" className="mt-5 block rounded-full bg-[#ffcf33] px-5 py-3 text-center text-sm font-bold text-[#17202a] hover:bg-[#f6bd16]">
            Proceed to checkout
          </Link>
          <Link href="/products" className="mt-3 block text-center text-sm font-semibold text-[#0f766e] hover:underline">
            Continue shopping
          </Link>
        </aside>
      </div>
    </div>
  );
}
