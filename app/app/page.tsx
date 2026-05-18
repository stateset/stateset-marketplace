import Link from 'next/link';
import { ProductCard } from '../components/ProductCard';
import { categories, formatCurrency } from '../lib/marketplace-data';
import { getMarketplaceProducts } from '../lib/icommerce-marketplace';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const products = await getMarketplaceProducts({ sort: 'featured' });
  const featured = products.slice(0, 4);
  const heroProduct = products[0];
  const dealProducts = products.slice(4, 8);
  const totalStock = products.reduce((sum, product) => sum + product.stock, 0);

  return (
    <div className="pb-10">
      <section className="bg-[#17202a] text-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 lg:grid-cols-[1fr_420px] lg:px-6">
          <div className="flex min-h-[360px] flex-col justify-between rounded-lg bg-[#0f766e] p-6 shadow-lg">
            <div>
              <p className="text-sm font-semibold uppercase text-[#ccfbf1]">StateSet iCommerce marketplace</p>
              <h1 className="mt-3 max-w-2xl text-4xl font-black leading-tight tracking-tight md:text-5xl">
                Buy infrastructure, compute, and supply-chain equipment with verifiable commerce.
              </h1>
              <p className="mt-4 max-w-2xl text-base text-[#e5edf5]">
                A multi-vendor storefront backed by `/home/dom/stateset-icommerce` for product, cart, and checkout operations.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/products" className="rounded-full bg-[#ffcf33] px-5 py-3 text-sm font-bold text-[#17202a] hover:bg-[#f6bd16]">
                Shop products
              </Link>
              <Link href="/seller" className="rounded-full border border-white/40 px-5 py-3 text-sm font-bold text-white hover:bg-white/10">
                Start selling
              </Link>
            </div>
          </div>

          {heroProduct && (
            <Link href={`/products/${heroProduct.slug}`} className="group overflow-hidden rounded-lg bg-white text-[#111827] shadow-lg">
              <div className="aspect-[4/3] overflow-hidden bg-[#eef3f7]">
                <img
                  src={heroProduct.imageUrl}
                  alt={heroProduct.imageAlt}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              </div>
              <div className="p-5">
                <div className="text-xs font-bold uppercase text-[#0f766e]">Deal of the day</div>
                <h2 className="mt-2 text-xl font-bold">{heroProduct.title}</h2>
                <p className="mt-2 text-sm text-[#526173]">{heroProduct.delivery}</p>
                <div className="mt-4 flex items-end gap-2">
                  <span className="text-3xl font-black">{formatCurrency(heroProduct.price)}</span>
                  {heroProduct.listPrice && (
                    <span className="pb-1 text-sm text-[#6b7280] line-through">{formatCurrency(heroProduct.listPrice)}</span>
                  )}
                </div>
              </div>
            </Link>
          )}
        </div>
      </section>

      <section className="mx-auto -mt-4 grid max-w-7xl gap-4 px-4 lg:grid-cols-4 lg:px-6">
        {[
          ['Products', products.length.toLocaleString(), 'iCommerce seeded listings'],
          ['Available units', totalStock.toLocaleString(), 'inventory-aware catalog'],
          ['Sellers', new Set(products.map((product) => product.seller)).size.toString(), 'agent-ready vendors'],
          ['Checkout', 'USDC', 'simulated iCommerce flow'],
        ].map(([label, value, caption]) => (
          <div key={label} className="rounded-lg border border-[#d7dee8] bg-white p-4 shadow-sm">
            <div className="text-xs font-bold uppercase text-[#526173]">{label}</div>
            <div className="mt-1 text-2xl font-black text-[#111827]">{value}</div>
            <div className="mt-1 text-xs text-[#526173]">{caption}</div>
          </div>
        ))}
      </section>

      <section className="mx-auto mt-8 max-w-7xl px-4 lg:px-6">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h2 className="text-2xl font-black">Shop by department</h2>
            <p className="text-sm text-[#526173]">Amazon-style departments for the StateSet commerce stack.</p>
          </div>
          <Link href="/products" className="hidden text-sm font-bold text-[#0f766e] hover:underline sm:inline">
            View all
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {categories.map((category) => (
            <Link
              key={category.slug}
              href={`/products?category=${category.slug}`}
              className="rounded-lg border border-[#d7dee8] bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="text-lg font-black text-[#111827]">{category.name}</div>
              <p className="mt-2 text-sm leading-5 text-[#526173]">{category.description}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-8 max-w-7xl px-4 lg:px-6">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h2 className="text-2xl font-black">Featured products</h2>
            <p className="text-sm text-[#526173]">Listings are seeded through the local iCommerce embedded engine.</p>
          </div>
          <Link href="/products?sort=rating" className="hidden text-sm font-bold text-[#0f766e] hover:underline sm:inline">
            Top rated
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {featured.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      <section className="mx-auto mt-8 max-w-7xl px-4 lg:px-6">
        <div className="rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-xl font-black">Procurement deals</h2>
              <p className="text-sm text-[#526173]">Bulk-friendly products with fulfillment metadata.</p>
            </div>
            <Link href="/products?q=bulk" className="text-sm font-bold text-[#0f766e] hover:underline">
              Explore
            </Link>
          </div>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {dealProducts.map((product) => (
              <Link key={product.id} href={`/products/${product.slug}`} className="flex gap-3 rounded border border-[#e5edf5] p-3 hover:border-[#0f766e]">
                <img src={product.imageUrl} alt={product.imageAlt} className="h-20 w-20 rounded object-cover" />
                <div>
                  <div className="line-clamp-2 text-sm font-bold">{product.shortTitle}</div>
                  <div className="mt-1 text-sm font-black">{formatCurrency(product.price)}</div>
                  <div className="text-xs text-[#526173]">{product.stock} available</div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
