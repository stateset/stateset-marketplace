import Link from 'next/link';
import { AddToCartButton } from './AddToCartButton';
import { SaveForLaterButton } from './SaveForLaterButton';
import { formatCurrency, type MarketplaceProduct } from '../lib/marketplace-data';

function Stars({ rating }: { rating: number }) {
  const rounded = Math.round(rating);
  return (
    <span className="text-[#d97706]" aria-label={`${rating.toFixed(1)} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, index) => (
        <span key={index}>{index < rounded ? '\u2605' : '\u2606'}</span>
      ))}
    </span>
  );
}

export function ProductCard({ product }: { product: MarketplaceProduct }) {
  const savings = product.listPrice ? product.listPrice - product.price : 0;

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-lg border border-[#d7dee8] bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <Link href={`/products/${product.slug}`} className="block bg-[#f3f6fa]">
        <div className="aspect-[4/3] overflow-hidden">
          <img
            src={product.imageUrl}
            alt={product.imageAlt}
            className="h-full w-full object-cover transition duration-300 hover:scale-105"
          />
        </div>
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-wrap gap-1">
          {product.badges.slice(0, 2).map((badge) => (
            <span key={badge} className="rounded bg-[#e7f7f2] px-2 py-0.5 text-[11px] font-semibold text-[#047857]">
              {badge}
            </span>
          ))}
        </div>
        <Link href={`/products/${product.slug}`} className="group">
          <h3 className="line-clamp-2 min-h-[40px] text-sm font-semibold leading-5 text-[#111827] group-hover:text-[#0f766e]">
            {product.title}
          </h3>
        </Link>
        <div className="text-xs text-[#526173]">
          <Stars rating={product.rating} /> <span className="ml-1">{product.reviews.toLocaleString()}</span>
        </div>
        <div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-bold text-[#111827]">{formatCurrency(product.price)}</span>
            {product.listPrice && (
              <span className="text-xs text-[#6b7280] line-through">{formatCurrency(product.listPrice)}</span>
            )}
          </div>
          {savings > 0 && (
            <div className="text-xs font-medium text-[#b45309]">Save {formatCurrency(savings)}</div>
          )}
        </div>
        <div className="mt-auto space-y-2">
          <div className="text-xs text-[#526173]">
            <span className="font-semibold text-[#111827]">{product.delivery}</span>
            <span className="block">Sold by {product.seller}</span>
          </div>
          <AddToCartButton
            compact
            productId={product.id}
            sku={product.sku}
            name={product.title}
            imageUrl={product.imageUrl}
            unitPrice={product.price}
          />
          <SaveForLaterButton
            compact
            id={product.id}
            slug={product.slug}
            sku={product.sku}
            title={product.title}
            price={product.price}
            imageUrl={product.imageUrl}
            imageAlt={product.imageAlt}
            seller={product.seller}
          />
        </div>
      </div>
    </article>
  );
}
