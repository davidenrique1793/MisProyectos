'use client';

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="flex-1 flex items-center justify-center py-8">
      <div className="w-full max-w-sm rounded-[20px] bg-light-surface-container-lowest border border-light-outline-variant p-6 text-center flex flex-col items-center gap-4">
        <h1 className="font-title text-lg font-semibold text-light-on-surface">
          Ocurrió un problema
        </h1>
        <p className="font-body text-sm text-light-on-surface-variant text-pretty">
          No pudimos cargar el catálogo en este momento. Intenta recargar la página.
        </p>
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center justify-center rounded-full bg-light-primary text-light-on-primary px-5 py-2.5 font-label text-sm font-medium transition-colors duration-150 ease-out hover:bg-light-primary-container cursor-pointer"
        >
          Reintentar
        </button>
      </div>
    </section>
  );
}
