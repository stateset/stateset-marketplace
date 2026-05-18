'use client';

import Link from 'next/link';
import { AddToCartButton } from '../../../components/AddToCartButton';
import { useSavedItems } from '../../../hooks/useSavedItems';
import { formatCurrency } from '../../../lib/marketplace-data';

export default function SavedItemsPage() {
  const { items, removeItem } = useSavedItems();

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
      <div className="rounded-lg border border-[#d7dee8] bg-white p-6 shadow-sm">
        <p className="text-sm font-bold uppercase text-[#0f766e]">Buyer account</p>
        <h1 className="mt-2 text-3xl font-black">Saved for later</h1>
        <p className="mt-3 text-[#526173]">Products saved locally in this browser for repeat procurement.</p>
      </div>

      {items.length === 0 ? (
        <section className="mt-6 rounded-lg border border-[#d7dee8] bg-white p-8 text-center shadow-sm">
          <h2 className="text-xl font-black">No saved items yet</h2>
          <p className="mt-2 text-[#526173]">Save products from the catalog or product detail pages.</p>
          <Link href="/products" className="mt-5 inline-flex rounded-full bg-[#ffcf33] px-5 py-3 text-sm font-bold text-[#17202a] hover:bg-[#f6bd16]">
            Browse products
          </Link>
        </section>
      ) : (
        <section className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <article key={item.sku} className="rounded-lg border border-[#d7dee8] bg-white p-4 shadow-sm">
              <Link href={`/products/${item.slug}`} className="flex gap-4">
                <img src={item.imageUrl} alt={item.imageAlt} className="h-24 w-24 rounded object-cover" />
                <div>
                  <h2 className="line-clamp-2 font-black hover:text-[#0f766e]">{item.title}</h2>
                  <p className="mt-1 text-sm text-[#526173]">Sold by {item.seller}</p>
                  <p className="mt-2 text-lg font-black">{formatCurrency(item.price)}</p>
                </div>
              </Link>
              <div className="mt-4 flex flex-wrap gap-2">
                <AddToCartButton
                  compact
                  productId={item.id}
                  sku={item.sku}
                  name={item.title}
                  imageUrl={item.imageUrl}
                  unitPrice={item.price}
                />
                <button
                  type="button"
                  onClick={() => removeItem(item.sku)}
                  className="rounded-full border border-[#c8d2df] px-3 py-1.5 text-xs font-bold hover:bg-[#f3f6fa]"
                >
                  Remove
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
