import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AddToCartButton } from '../../../components/AddToCartButton';
import { BuyNowButton } from '../../../components/BuyNowButton';
import { ProductReviewForm } from '../../../components/ProductReviewForm';
import { SaveForLaterButton } from '../../../components/SaveForLaterButton';
import { formatCurrency } from '../../../lib/marketplace-data';
import { getMarketplaceProduct, getMarketplaceProducts } from '../../../lib/icommerce-marketplace';
import { getProductReviews, getReviewSummary } from '../../../lib/marketplace-reviews';

interface ProductPageProps {
  params: {
    slug: string;
  };
}

export const dynamic = 'force-dynamic';

function Stars({ rating }: { rating: number }) {
  const rounded = Math.round(rating);
  return (
    <span className="text-[#d97706]">
      {Array.from({ length: 5 }, (_, index) => (
        <span key={index}>{index < rounded ? '\u2605' : '\u2606'}</span>
      ))}
    </span>
  );
}

export default async function ProductPage({ params }: ProductPageProps) {
  const product = await getMarketplaceProduct(params.slug);

  if (!product) {
    notFound();
  }

  const [relatedProducts, reviews, reviewSummary] = await Promise.all([
    getMarketplaceProducts({ category: product.category }),
    getProductReviews(product.slug),
    getReviewSummary(product.slug, product.rating, product.reviews),
  ]);
  const related = relatedProducts.filter((item) => item.id !== product.id).slice(0, 3);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
      <div className="mb-4 text-sm text-[#526173]">
        <Link href="/products" className="hover:text-[#0f766e]">Products</Link>
        <span> / </span>
        <Link href={`/products?category=${product.category}`} className="hover:text-[#0f766e]">{product.categoryName}</Link>
      </div>

      <div className="grid gap-6 rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm lg:grid-cols-[minmax(320px,520px)_1fr_320px]">
        <section>
          <div className="overflow-hidden rounded-lg bg-[#f3f6fa]">
            <img src={product.imageUrl} alt={product.imageAlt} className="aspect-square w-full object-cover" />
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="aspect-square rounded border border-[#d7dee8] bg-[#f3f6fa]">
                <img src={product.imageUrl} alt="" className="h-full w-full rounded object-cover" />
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-5">
          <div>
            <h1 className="text-2xl font-black leading-tight text-[#111827]">{product.title}</h1>
            <p className="mt-2 text-sm text-[#526173]">by {product.seller}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <Stars rating={reviewSummary.rating} />
              <span className="font-semibold text-[#0f766e]">{reviewSummary.rating.toFixed(1)}</span>
              <span className="text-[#526173]">{reviewSummary.count.toLocaleString()} customer reviews</span>
            </div>
          </div>

          <div className="border-y border-[#e5edf5] py-5">
            <div className="flex items-end gap-3">
              <span className="text-4xl font-black">{formatCurrency(product.price)}</span>
              {product.listPrice && (
                <span className="pb-1 text-sm text-[#6b7280] line-through">{formatCurrency(product.listPrice)}</span>
              )}
            </div>
            <p className="mt-2 text-sm text-[#526173]">Price includes iCommerce cart support. Escrow contract handoff can be enabled for production checkout.</p>
          </div>

          <div>
            <h2 className="text-sm font-black uppercase text-[#526173]">About this item</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-[#243142]">
              {product.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-black uppercase text-[#526173]">Specifications</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {Object.entries(product.specs).map(([key, value]) => (
                <div key={key} className="rounded border border-[#e5edf5] p-3">
                  <div className="text-xs font-bold uppercase text-[#526173]">{key}</div>
                  <div className="mt-1 text-sm font-semibold">{value}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <aside className="h-fit rounded-lg border border-[#d7dee8] p-4 shadow-sm">
          <div className="text-3xl font-black">{formatCurrency(product.price)}</div>
          <div className="mt-3 text-sm">
            <div className="font-bold text-[#047857]">{product.delivery}</div>
            <div className="mt-1 text-[#526173]">{product.returnWindow}</div>
            <div className="mt-1 text-[#526173]">Fulfilled by {product.fulfillment}</div>
          </div>
          <div className="mt-4 rounded bg-[#eefcf8] p-3 text-sm text-[#047857]">
            {product.stock > 10 ? 'In stock' : `Only ${product.stock} left in stock`}
          </div>
          <div className="mt-4">
            <AddToCartButton
              productId={product.id}
              sku={product.sku}
              name={product.title}
              imageUrl={product.imageUrl}
              unitPrice={product.price}
            />
          </div>
          <BuyNowButton
            productId={product.id}
            sku={product.sku}
            name={product.title}
            imageUrl={product.imageUrl}
            unitPrice={product.price}
          />
          <div className="mt-3">
            <SaveForLaterButton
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
          <dl className="mt-5 space-y-2 text-xs text-[#526173]">
            <div className="flex justify-between gap-3">
              <dt>SKU</dt>
              <dd className="font-mono text-[#111827]">{product.sku}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Seller agent</dt>
              <dd className="font-mono text-[#111827]">{product.sellerAgent}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Condition</dt>
              <dd className="capitalize text-[#111827]">{product.condition}</dd>
            </div>
          </dl>
        </aside>
      </div>

      {related.length > 0 && (
        <section className="mt-6 rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm">
          <h2 className="text-xl font-black">Related products</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {related.map((item) => (
              <Link key={item.id} href={`/products/${item.slug}`} className="flex gap-3 rounded border border-[#e5edf5] p-3 hover:border-[#0f766e]">
                <img src={item.imageUrl} alt={item.imageAlt} className="h-20 w-20 rounded object-cover" />
                <div>
                  <div className="line-clamp-2 text-sm font-bold">{item.title}</div>
                  <div className="mt-1 text-sm font-black">{formatCurrency(item.price)}</div>
                  <div className="text-xs text-[#526173]">{item.delivery}</div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="mt-6 grid gap-6 lg:grid-cols-[320px_1fr]">
        <div className="rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm">
          <h2 className="text-xl font-black">Customer reviews</h2>
          <div className="mt-3 flex items-center gap-2">
            <Stars rating={reviewSummary.rating} />
            <span className="text-lg font-black">{reviewSummary.rating.toFixed(1)}</span>
            <span className="text-sm text-[#526173]">out of 5</span>
          </div>
          <p className="mt-1 text-sm text-[#526173]">{reviewSummary.count.toLocaleString()} global ratings</p>
          <div className="mt-5 space-y-2">
            {[5, 4, 3, 2, 1].map((rating) => {
              const count = reviewSummary.distribution[rating as 1 | 2 | 3 | 4 | 5];
              const pct = reviewSummary.count > 0 ? Math.round((count / reviewSummary.count) * 100) : 0;
              return (
                <div key={rating} className="grid grid-cols-[52px_1fr_44px] items-center gap-2 text-sm">
                  <span>{rating} star</span>
                  <div className="h-3 overflow-hidden rounded-full bg-[#e5edf5]">
                    <div className="h-full bg-[#ffcf33]" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-right text-[#526173]">{pct}%</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-4">
          <ProductReviewForm productSlug={product.slug} />
          {reviews.length === 0 ? (
            <div className="rounded-lg border border-[#d7dee8] bg-white p-5 text-[#526173] shadow-sm">
              No written reviews yet. The rating summary uses seeded marketplace data until customers submit reviews.
            </div>
          ) : (
            reviews.map((review) => (
              <article key={review.id} className="rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Stars rating={review.rating} />
                  <h3 className="font-black">{review.title}</h3>
                </div>
                <div className="mt-1 text-sm text-[#526173]">
                  By {review.authorName} on {new Date(review.createdAt).toLocaleDateString()}
                </div>
                {review.verifiedPurchase && (
                  <div className="mt-2 text-xs font-bold uppercase text-[#c2410c]">Verified purchase</div>
                )}
                <p className="mt-3 text-sm leading-6 text-[#243142]">{review.body}</p>
                <button className="mt-4 rounded border border-[#c8d2df] px-3 py-1.5 text-xs font-bold hover:bg-[#f3f6fa]">
                  Helpful ({review.helpfulCount})
                </button>
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
