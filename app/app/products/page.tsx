import { ProductSearchClient } from '../../components/ProductSearchClient';
import { getMarketplaceProducts } from '../../lib/icommerce-marketplace';

interface ProductsPageProps {
  searchParams?: {
    q?: string;
    category?: string;
    sort?: 'featured' | 'price-asc' | 'price-desc' | 'rating' | 'newest';
  };
}

export default async function ProductsPage({ searchParams }: ProductsPageProps) {
  const products = await getMarketplaceProducts();

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
      <ProductSearchClient
        initialProducts={products}
        initialQuery={searchParams?.q || ''}
        initialCategory={searchParams?.category || 'all'}
        initialSort={searchParams?.sort || 'featured'}
      />
    </div>
  );
}
