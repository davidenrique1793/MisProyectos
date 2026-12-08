'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { LIMITS } from '@/server/limits';

interface CatalogToolbarProps {
  initialQuery: string;
  initialCategory: string;
  categories: string[];
}

export function CatalogToolbar({
  initialQuery,
  initialCategory,
  categories,
}: CatalogToolbarProps) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);

  function navigateWith(nextQuery: string, nextCategory: string) {
    const params = new URLSearchParams();
    const trimmed = nextQuery.trim().slice(0, LIMITS.MAX_SEARCH_QUERY_LENGTH);
    if (trimmed) params.set('q', trimmed);
    if (nextCategory) params.set('category', nextCategory);
    const qs = params.toString();
    router.push(qs ? `/?${qs}` : '/');
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    navigateWith(query, initialCategory);
  }

  const hasActiveFilter = Boolean(initialQuery || initialCategory);

  return (
    <section aria-label="Filtros del catálogo" className="flex flex-col gap-3">
      <form onSubmit={handleSubmit} className="flex items-center gap-2 max-w-2xl">
        <label className="relative flex items-center flex-1 min-w-0">
          <span className="sr-only">Buscar por nombre, SKU o categoría</span>
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            className="w-5 h-5 text-light-on-surface-variant absolute left-3.5 md:left-4 pointer-events-none"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            name="q"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={LIMITS.MAX_SEARCH_QUERY_LENGTH}
            placeholder="Buscar por nombre, SKU o categoría..."
            className={`w-full rounded-full bg-light-surface-container-lowest border ${
              initialQuery
                ? 'border-light-primary'
                : 'border-light-outline-variant'
            } pl-10 md:pl-11 pr-3.5 md:pr-4 py-2.5 font-body text-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none`}
          />
        </label>

        <button
          type="submit"
          className="inline-flex items-center justify-center shrink-0 rounded-full bg-light-primary text-light-on-primary px-4 md:px-5 py-2.5 font-label text-sm font-medium transition-colors duration-150 ease-out hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary cursor-pointer"
        >
          Buscar
        </button>

        {hasActiveFilter ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              router.push('/');
            }}
            className="inline-flex items-center justify-center shrink-0 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface px-3.5 md:px-4 py-2.5 font-label text-sm font-medium transition-colors duration-150 ease-out hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary cursor-pointer"
          >
            Limpiar
          </button>
        ) : null}
      </form>

      {categories.length > 0 ? (
        <div
          role="group"
          aria-label="Categorías"
          className="flex items-center gap-2 overflow-x-auto pb-1"
        >
          <button
            type="button"
            aria-pressed={initialCategory === ''}
            onClick={() => navigateWith(query, '')}
            className={`shrink-0 inline-flex items-center justify-center rounded-full px-4 py-1.5 font-label text-xs font-medium transition-colors duration-150 ease-out cursor-pointer ${
              initialCategory === ''
                ? 'bg-light-primary text-light-on-primary'
                : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low'
            }`}
          >
            Todas
          </button>

          {categories.map((cat) => {
            const norm = cat.trim().replace(/\s+/g, ' ').toLowerCase();
            const active = initialCategory === norm;
            return (
              <button
                key={norm}
                type="button"
                aria-pressed={active}
                onClick={() => navigateWith(query, norm)}
                className={`shrink-0 inline-flex items-center justify-center rounded-full px-4 py-1.5 font-label text-xs font-medium transition-colors duration-150 ease-out cursor-pointer ${
                  active
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
