import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="flex-1 flex items-center justify-center py-8">
      <div className="w-full max-w-sm rounded-[20px] bg-light-surface-container-lowest border border-light-outline-variant p-6 text-center flex flex-col items-center gap-4">
        <h1 className="font-title text-lg font-semibold text-light-on-surface">
          Producto no encontrado
        </h1>
        <p className="font-body text-sm text-light-on-surface-variant text-pretty">
          El producto que buscas no existe o no está publicado actualmente.
        </p>
        <Link
          href="/"
          className="inline-flex items-center justify-center rounded-full bg-light-primary text-light-on-primary px-5 py-2.5 font-label text-sm font-medium transition-colors duration-150 ease-out hover:bg-light-primary-container"
        >
          Ir al catálogo
        </Link>
      </div>
    </section>
  );
}
