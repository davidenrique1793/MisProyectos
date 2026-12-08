import type { Metadata } from 'next';
import { DM_Sans, Inter } from 'next/font/google';
import Image from 'next/image';
import Link from 'next/link';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-dm-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'BEYALUZ — Catálogo de Ropa',
  description: 'Catálogo público de prendas con disponibilidad por color y talla.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={`${inter.variable} ${dmSans.variable}`}>
      <body className="min-h-screen flex flex-col bg-light-surface text-light-on-surface font-body antialiased">
        <header className="sticky top-0 z-20 bg-light-surface/95 backdrop-blur-sm border-b border-light-outline-variant">
          <div className="max-w-6xl mx-auto px-4 md:px-6 py-3.5 md:py-4 flex items-center justify-between gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 font-headline text-[22px] leading-[28px] font-semibold text-light-on-surface tracking-tight"
            >
              <Image
                src="/logo-beyaluz.jpeg"
                alt="Logo Beyaluz"
                width={36}
                height={36}
                className="w-8 h-8 md:w-9 md:h-9 rounded-full object-cover border border-light-outline-variant"
              />
              <span>BEYALUZ</span>
            </Link>
            <span
              role="status"
              className="inline-flex items-center rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant px-3 md:px-3.5 py-1 font-label text-xs font-medium"
            >
              Precios en USD
            </span>
          </div>
        </header>
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 md:px-6 py-6 md:py-8 flex flex-col gap-6">
          {children}
        </main>
      </body>
    </html>
  );
}
