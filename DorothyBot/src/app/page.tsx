import Link from 'next/link';
import { CatalogToolbar } from '@/components/catalog-toolbar';
import { Pagination } from '@/components/pagination';
import { ProductCard } from '@/components/product-card';
import {
  clampCatalogPage,
  listPublicCatalog,
  normalizeCategoryFilter,
  sanitizeSearchQuery,
} from '@/server/catalog/queries';

export const revalidate = 300;

interface HomePageProps {
  searchParams: Promise<{
    q?: string;
    category?: string;
    page?: string;
  }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const resolved = await searchParams;
  const q = sanitizeSearchQuery(resolved.q);
  const category = normalizeCategoryFilter(resolved.category);
  const page = clampCatalogPage(resolved.page);

  const catalog = await listPublicCatalog({ q, category, page });
  const hasFilters = Boolean(q || category);

  return (
    <div className="flex-1 flex flex-col gap-6">
      <CatalogToolbar
        initialQuery={q}
        initialCategory={category}
        categories={catalog.categories}
      />

      {catalog.items.length === 0 ? (
        <section
          aria-label="Estado vacío"
          className="flex-1 flex items-center justify-center py-8"
        >
          <article className="w-full max-w-sm rounded-[20px] bg-light-surface-container-lowest border border-light-outline-variant p-6 text-center flex flex-col items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-light-surface-container-low border border-light-outline-variant flex items-center justify-center text-light-primary">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                className="w-6 h-6"
              >
                <path
                  d="m3 3 18 18M10.5 6.2A5.5 5.5 0 0 1 16.5 11.5c0 .9-.22 1.75-.6 2.5M6.2 10.5A5.5 5.5 0 0 0 13.5 16.5M20 20l-3.5-3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <div className="flex flex-col gap-1">
              <h1 className="font-title text-lg font-semibold text-light-on-surface text-balance">
                No encontramos prendas
              </h1>
              <p className="font-body text-sm text-light-on-surface-variant text-pretty">
                {q
                  ? `No hay resultados para «${q}». Prueba con otro nombre, SKU o limpia los filtros activos.`
                  : hasFilters
                    ? 'No hay prendas publicadas en esta categoría. Prueba con otra categoría o limpia los filtros.'
                    : 'Aún no hay prendas publicadas en el catálogo.'}
              </p>
            </div>

            {hasFilters ? (
              <Link
                href="/"
                className="inline-flex items-center justify-center rounded-full bg-light-primary text-light-on-primary px-5 py-2.5 font-label text-sm font-medium transition-colors duration-150 ease-out hover:bg-light-primary-container"
              >
                Limpiar filtros
              </Link>
            ) : null}
          </article>
        </section>
      ) : (
        <section aria-label="Productos">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4 items-stretch">
            {catalog.items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
          <Pagination
            page={catalog.page}
            totalPages={catalog.totalPages}
            q={q}
            category={category}
          />
        </section>
      )}
    </div>
  );
}
