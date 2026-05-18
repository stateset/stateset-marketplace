import './globals.css';
import type { Metadata } from 'next';
import { Nav } from '../components/Nav';
import { Providers } from '../components/Providers';

export const metadata: Metadata = {
  title: 'StateSet Commerce Marketplace',
  description: 'Amazon-style multi-vendor marketplace powered by StateSet iCommerce',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#eef3f7] text-[#111827] antialiased">
        <Providers>
          <Nav />
          <main>{children}</main>
        </Providers>
      </body>
    </html>
  );
}
