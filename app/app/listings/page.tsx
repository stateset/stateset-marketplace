import Link from 'next/link';
import { getSellerMarketplaceProducts } from '../../lib/icommerce-marketplace';
import { formatCurrency } from '../../lib/marketplace-data';
import { requireMarketplaceSession } from '../../lib/marketplace-session';

export const dynamic = 'force-dynamic';

export default async function ListingsPage() {
  const session = requireMarketplaceSession();
  const products = await getSellerMarketplaceProducts(session.sellerId);
  const activeProducts = products.filter((product) => product.stock > 0);
  const lowStockProducts = products.filter((product) => product.stock > 0 && product.stock <= 10);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-sm font-bold uppercase text-[#0f766e]">Catalog operations</p>
          <h1 className="mt-1 text-3xl font-black">Listings</h1>
          <p className="mt-2 text-sm text-[#526173]">
            Your seller-owned listings synchronized from the local StateSet iCommerce product and inventory APIs.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/seller" className="rounded-full bg-[#ffcf33] px-5 py-3 text-sm font-bold text-[#17202a] hover:bg-[#f6bd16]">
            Add listing
          </Link>
          <Link href="/products" className="rounded-full border border-[#c8d2df] bg-white px-5 py-3 text-sm font-bold hover:bg-[#f3f6fa]">
            View storefront
          </Link>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {[
          ['Total listings', products.length.toLocaleString()],
          ['Active listings', activeProducts.length.toLocaleString()],
          ['Low stock', lowStockProducts.length.toLocaleString()],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-[#d7dee8] bg-white p-4 shadow-sm">
            <div className="text-xs font-bold uppercase text-[#526173]">{label}</div>
            <div className="mt-1 text-2xl font-black">{value}</div>
          </div>
        ))}
      </div>

      <section className="mt-6 overflow-hidden rounded-lg border border-[#d7dee8] bg-white shadow-sm">
        <div className="border-b border-[#e5edf5] px-5 py-4">
          <h2 className="text-lg font-black">Listing inventory</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-sm">
            <thead className="bg-[#f3f6fa] text-xs uppercase text-[#526173]">
              <tr>
                {['Product', 'Department', 'Seller', 'Price', 'Stock', 'Rating', 'Status'].map((heading) => (
                  <th key={heading} className="px-5 py-3 text-left font-black">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5edf5]">
              {products.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-[#526173]">
                    No seller-owned listings yet. Create one from Seller Center.
                  </td>
                </tr>
              ) : products.map((product) => (
                <tr key={product.id} className="hover:bg-[#f8fafc]">
                  <td className="px-5 py-4">
                    <Link href={`/products/${product.slug}`} className="flex items-center gap-3 hover:text-[#0f766e]">
                      <img src={product.imageUrl} alt="" className="h-12 w-12 rounded bg-[#f3f6fa] object-cover" />
                      <div>
                        <div className="line-clamp-1 max-w-[360px] font-bold">{product.title}</div>
                        <div className="font-mono text-xs text-[#526173]">{product.sku}</div>
                      </div>
                    </Link>
                  </td>
                  <td className="px-5 py-4">{product.categoryName}</td>
                  <td className="px-5 py-4">
                    <div className="font-bold">{product.seller}</div>
                    <div className="font-mono text-xs text-[#526173]">{product.sellerAgent}</div>
                  </td>
                  <td className="px-5 py-4 font-black">{formatCurrency(product.price)}</td>
                  <td className="px-5 py-4">
                    <span className={product.stock <= 10 ? 'font-black text-[#c2410c]' : 'font-black text-[#047857]'}>
                      {product.stock}
                    </span>
                  </td>
                  <td className="px-5 py-4">{product.rating ? `${product.rating.toFixed(1)} (${product.reviews})` : 'New'}</td>
                  <td className="px-5 py-4">
                    <span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${
                      product.stock > 0
                        ? 'border-[#a7f3d0] bg-[#ecfdf5] text-[#047857]'
                        : 'border-[#fecaca] bg-[#fef2f2] text-[#b91c1c]'
                    }`}>
                      {product.stock > 0 ? 'active' : 'out of stock'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
