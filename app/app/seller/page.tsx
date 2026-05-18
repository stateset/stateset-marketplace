import Link from 'next/link';
import { SellerFulfillmentQueue } from '../../components/SellerFulfillmentQueue';
import { SellerInventoryAdjuster } from '../../components/SellerInventoryAdjuster';
import { SellerListingForm } from '../../components/SellerListingForm';
import { getSellerOperationsSummary } from '../../lib/icommerce-marketplace';
import { formatCurrency } from '../../lib/marketplace-data';
import { requireMarketplaceSession } from '../../lib/marketplace-session';

export const dynamic = 'force-dynamic';

export default async function SellerPage() {
  const session = requireMarketplaceSession();
  const summary = await getSellerOperationsSummary(session.sellerId);
  const newestListings = summary.products.slice(0, 6);
  const inventoryValue = summary.products.reduce((sum, product) => sum + product.price * product.stock, 0);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
      <div className="grid gap-6 lg:grid-cols-[1fr_420px]">
        <div className="space-y-6">
          <section className="rounded-lg border border-[#d7dee8] bg-white p-6 shadow-sm">
            <p className="text-sm font-bold uppercase text-[#0f766e]">Seller Center</p>
            <h1 className="mt-2 text-3xl font-black">Manage your StateSet marketplace business</h1>
            <p className="mt-3 max-w-2xl text-[#526173]">
              Products, carts, and orders are powered by the local `/home/dom/stateset-icommerce` embedded engine. This seller session can only manage listings it creates.
            </p>

            <div className="mt-6 grid gap-4 md:grid-cols-4">
              {[
                ['Listings', summary.products.length.toLocaleString()],
                ['Inventory units', summary.totalInventory.toLocaleString()],
                ['Inventory value', formatCurrency(inventoryValue)],
                ['Seller orders', summary.orders.length.toLocaleString()],
              ].map(([label, value]) => (
                <div key={label} className="rounded border border-[#e5edf5] p-4">
                  <div className="text-xs font-bold uppercase text-[#526173]">{label}</div>
                  <div className="mt-1 text-2xl font-black">{value}</div>
                </div>
              ))}
            </div>
          </section>

          <section className="overflow-hidden rounded-lg border border-[#d7dee8] bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-[#e5edf5] px-5 py-4">
              <div>
                <h2 className="text-lg font-black">Active listings</h2>
                <p className="text-sm text-[#526173]">Your storefront products with iCommerce inventory readings.</p>
              </div>
              <Link href="/listings" className="text-sm font-bold text-[#0f766e] hover:underline">
                Manage all
              </Link>
            </div>
            <div className="divide-y divide-[#e5edf5]">
              {newestListings.length === 0 ? (
                <div className="p-6 text-sm text-[#526173]">
                  Create a listing to start managing seller-owned inventory.
                </div>
              ) : newestListings.map((product) => (
                <div key={product.id} className="grid gap-3 p-4 hover:bg-[#f8fafc] sm:grid-cols-[56px_1fr_180px]">
                  <Link href={`/products/${product.slug}`} className="contents">
                    <img src={product.imageUrl} alt="" className="h-14 w-14 rounded object-cover" />
                    <div>
                      <div className="font-bold">{product.title}</div>
                      <div className="mt-1 font-mono text-xs text-[#526173]">{product.sku}</div>
                      <div className="mt-1 font-black">{formatCurrency(product.price)}</div>
                    </div>
                  </Link>
                  <SellerInventoryAdjuster sku={product.sku} stock={product.stock} />
                </div>
              ))}
            </div>
          </section>

          <SellerFulfillmentQueue orders={summary.orders} />
        </div>

        <aside className="space-y-6">
          <SellerListingForm />
          <section className="rounded-lg border border-[#d7dee8] bg-white p-5 shadow-sm">
            <h2 className="text-lg font-black">Launch checklist</h2>
            <div className="mt-4 space-y-3 text-sm">
              {[
                ['Product API', 'Products and variants are created in iCommerce.'],
                ['Cart API', 'Storefront carts persist through the embedded engine.'],
                ['Checkout API', 'Checkout creates iCommerce orders.'],
                ['Next step', 'Wire seller identity, escrow payout routing, and fulfillment SLAs.'],
              ].map(([title, copy]) => (
                <div key={title} className="rounded border border-[#e5edf5] p-3">
                  <div className="font-black">{title}</div>
                  <p className="mt-1 text-[#526173]">{copy}</p>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
