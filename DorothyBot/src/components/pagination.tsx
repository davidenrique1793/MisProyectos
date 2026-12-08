import Link from 'next/link';

interface PaginationProps {
  page: number;
  totalPages: number;
  q: string;
  category: string;
}

function buildPageHref(page: number, q: string, category: string): string {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (category) params.set('category', category);
  if (page > 1) params.set('page', String(page));
  const qs = params.toString();
  return qs ? `/?${qs}` : '/';
}

export function Pagination({ page, totalPages, q, category }: PaginationProps) {
  if (totalPages <= 1) return null;

  return (
    <nav
      aria-label="Paginación"
      className="mt-6 flex items-center justify-between sm:justify-center gap-2 sm:gap-4 pt-4 border-t border-light-outline-variant"
    >
      {page > 1 ? (
        <Link
          href={buildPageHref(page - 1, q, category)}
          className="inline-flex items-center justify-center rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface px-4 md:px-5 py-2 font-label text-sm font-medium transition-colors duration-150 ease-out hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
        >
          Anterior
        </Link>
      ) : (
        <span
          aria-disabled="true"
          className="inline-flex items-center justify-center rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant px-4 md:px-5 py-2 font-label text-sm font-medium cursor-not-allowed"
        >
          Anterior
        </span>
      )}

      <span className="font-body text-sm text-light-on-surface-variant tabular-nums">
        Página {page} de {totalPages}
      </span>

      {page < totalPages ? (
        <Link
          href={buildPageHref(page + 1, q, category)}
          className="inline-flex items-center justify-center rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface px-4 md:px-5 py-2 font-label text-sm font-medium transition-colors duration-150 ease-out hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
        >
          Siguiente
        </Link>
      ) : (
        <span
          aria-disabled="true"
          className="inline-flex items-center justify-center rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant px-4 md:px-5 py-2 font-label text-sm font-medium cursor-not-allowed"
        >
          Siguiente
        </span>
      )}
    </nav>
  );
}
