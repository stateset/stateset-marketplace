'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { useCart } from '../hooks/useCart';
import { categories } from '../lib/marketplace-data';
import { SavedItemsNavCount } from './SavedItemsNavCount';

const links = [
  { href: '/products', label: 'Products' },
  { href: '/seller', label: 'Sell' },
  { href: '/orders', label: 'Orders' },
  { href: '/account', label: 'Account' },
  { href: '/agents', label: 'Agents' },
];

export function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const { itemCount } = useCart();
  const [search, setSearch] = useState('');

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (search.trim()) {
      params.set('q', search.trim());
    }
    router.push(`/products${params.toString() ? `?${params.toString()}` : ''}`);
  }

  return (
    <header className="sticky top-0 z-50 shadow-sm" role="banner">
      <div className="bg-[#17202a] text-white">
        <div className="mx-auto flex min-h-16 max-w-7xl flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:px-6">
          <div className="flex items-center justify-between gap-4">
            <Link href="/" className="flex items-center gap-3" aria-label="StateSet Commerce Marketplace home">
              <span className="grid h-9 w-9 place-items-center rounded bg-[#ffcf33] text-sm font-black text-[#17202a]">
                SS
              </span>
              <span className="leading-tight">
                <span className="block text-sm font-bold">StateSet</span>
                <span className="block text-xs text-[#c8d2df]">Commerce Marketplace</span>
              </span>
            </Link>
            <Link
              href="/cart"
              className="relative rounded px-3 py-2 text-sm font-semibold hover:bg-white/10 lg:hidden"
              aria-label={`Cart with ${itemCount} items`}
            >
              Cart
              <span className="ml-1 rounded-full bg-[#ffcf33] px-2 py-0.5 text-xs text-[#17202a]">{itemCount}</span>
            </Link>
          </div>

          <form onSubmit={submitSearch} className="flex flex-1 overflow-hidden rounded-md bg-white ring-2 ring-transparent focus-within:ring-[#ffcf33]">
            <select
              aria-label="Search department"
              className="hidden border-r border-[#d7dee8] bg-[#f3f6fa] px-3 text-sm text-[#111827] outline-none md:block"
              onChange={(event) => {
                const value = event.target.value;
                if (value !== 'all') {
                  router.push(`/products?category=${value}`);
                }
              }}
              defaultValue="all"
            >
              <option value="all">All</option>
              {categories.map((category) => (
                <option key={category.slug} value={category.slug}>
                  {category.name}
                </option>
              ))}
            </select>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search compute, fulfillment, security, and supply-chain products"
              className="min-w-0 flex-1 px-4 py-2.5 text-sm text-[#111827] outline-none"
            />
            <button type="submit" className="bg-[#ffcf33] px-5 text-sm font-bold text-[#17202a] hover:bg-[#f6bd16]">
              Search
            </button>
          </form>

          <div className="hidden items-center gap-2 lg:flex">
            <Link href="/account/saved" className="rounded px-3 py-2 text-xs font-semibold hover:bg-white/10">
              Saved <SavedItemsNavCount />
            </Link>
            <Link href="/seller" className="rounded px-3 py-2 text-xs font-semibold hover:bg-white/10">
              Seller Center
            </Link>
            <Link href="/cart" className="rounded px-3 py-2 text-sm font-bold hover:bg-white/10" aria-label={`Cart with ${itemCount} items`}>
              Cart <span className="text-[#ffcf33]">{itemCount}</span>
            </Link>
          </div>
        </div>
      </div>
      <nav className="bg-[#22313f] text-sm text-white" role="navigation" aria-label="Marketplace navigation">
        <div className="mx-auto flex max-w-7xl items-center gap-2 overflow-x-auto px-4 py-2 lg:px-6">
          {links.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`whitespace-nowrap rounded px-3 py-1.5 font-medium transition ${
                  active ? 'bg-white text-[#17202a]' : 'text-[#e5edf5] hover:bg-white/10'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                {link.label}
              </Link>
            );
          })}
          <span className="ml-auto hidden whitespace-nowrap text-xs text-[#c8d2df] md:inline">
            Powered by /home/dom/stateset-icommerce
          </span>
        </div>
      </nav>
    </header>
  );
}
