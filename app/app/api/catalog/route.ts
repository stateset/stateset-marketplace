import { NextResponse } from 'next/server';
import { getMarketplaceProducts } from '../../../lib/icommerce-marketplace';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const products = await getMarketplaceProducts({
    q: searchParams.get('q') || undefined,
    category: searchParams.get('category') || undefined,
    sort: (searchParams.get('sort') as 'featured' | 'price-asc' | 'price-desc' | 'rating' | 'newest' | null) || undefined,
  });

  return NextResponse.json({ products, source: '/home/dom/stateset-icommerce/bindings/node' });
}
