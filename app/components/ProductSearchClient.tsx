'use client';

import { useMemo, useState } from 'react';
import { categories, type MarketplaceProduct } from '../lib/marketplace-data';
import { ProductCard } from './ProductCard';

interface ProductSearchClientProps {
  initialProducts: MarketplaceProduct[];
  initialQuery?: string;
  initialCategory?: string;
  initialSort?: string;
}

export function ProductSearchClient({
  initialProducts,
  initialQuery = '',
  initialCategory = 'all',
  initialSort = 'featured',
}: ProductSearchClientProps) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory || 'all');
  const [sort, setSort] = useState(initialSort);
  const [minRating, setMinRating] = useState('0');

  const products = useMemo(() => {
    const q = query.trim().toLowerCase();
    const min = Number(minRating);
    const filtered = initialProducts.filter((product) => {
      const matchesQuery =
        !q ||
        [
          product.title,
          product.description,
          product.categoryName,
          product.seller,
          product.sku,
          ...product.badges,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q);
      const matchesCategory = category === 'all' || product.category === category;
      const matchesRating = product.rating >= min;
      return matchesQuery && matchesCategory && matchesRating;
    });

    switch (sort) {
      case 'price-asc':
        return filtered.sort((a, b) => a.price - b.price);
      case 'price-desc':
        return filtered.sort((a, b) => b.price - a.price);
      case 'rating':
        return filtered.sort((a, b) => b.rating - a.rating);
      case 'newest':
        return filtered.reverse();
      default:
        return filtered;
    }
  }, [category, initialProducts, minRating, query, sort]);

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
      <aside className="space-y-5 rounded-lg border border-[#d7dee8] bg-white p-4 lg:sticky lg:top-24 lg:self-start">
        <div>
          <label htmlFor="catalog-search" className="text-xs font-bold uppercase text-[#526173]">
            Search
          </label>
          <input
            id="catalog-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search products"
            className="mt-2 w-full rounded border border-[#c8d2df] px-3 py-2 text-sm outline-none focus:border-[#0f766e] focus:ring-2 focus:ring-[#99f6e4]"
          />
        </div>
        <div>
          <label htmlFor="category" className="text-xs font-bold uppercase text-[#526173]">
            Department
          </label>
          <select
            id="category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="mt-2 w-full rounded border border-[#c8d2df] px-3 py-2 text-sm outline-none focus:border-[#0f766e]"
          >
            <option value="all">All departments</option>
            {categories.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="rating" className="text-xs font-bold uppercase text-[#526173]">
            Customer rating
          </label>
          <select
            id="rating"
            value={minRating}
            onChange={(event) => setMinRating(event.target.value)}
            className="mt-2 w-full rounded border border-[#c8d2df] px-3 py-2 text-sm outline-none focus:border-[#0f766e]"
          >
            <option value="0">Any rating</option>
            <option value="4">4 stars and up</option>
            <option value="4.5">4.5 stars and up</option>
          </select>
        </div>
      </aside>

      <section>
        <div className="mb-4 flex flex-col gap-3 rounded-lg border border-[#d7dee8] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-[#111827]">Marketplace Products</h1>
            <p className="text-sm text-[#526173]">
              {products.length} results from iCommerce-backed listings
            </p>
          </div>
          <select
            aria-label="Sort products"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
            className="rounded border border-[#c8d2df] px-3 py-2 text-sm outline-none focus:border-[#0f766e]"
          >
            <option value="featured">Featured</option>
            <option value="rating">Avg. customer review</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
            <option value="newest">Newest arrivals</option>
          </select>
        </div>

        {products.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#b7c3d0] bg-white p-10 text-center text-[#526173]">
            No products match the current filters.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
