import Image from 'next/image';
import Link from 'next/link';
import { formatPriceUsd, type PublicProductSummary } from '@/server/catalog/types';

interface ProductCardProps {
  product: PublicProductSummary;
}

export function ProductCard({ product }: ProductCardProps) {
  return (
    <Link
      href={`/productos/${product.id}`}
      className="group flex flex-col h-full rounded-[16px] bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
    >
      <div className="relative aspect-[4/5] w-full bg-light-surface-container-low overflow-hidden">
        {product.coverImage ? (
          <Image
            src={product.coverImage.url}
            alt={product.name}
            fill
            sizes="(max-width: 768px) 50vw, (max-width: 1024px) 33vw, 25vw"
            className={`object-cover transition-transform duration-200 group-hover:scale-[1.02] ${
              product.isSoldOut ? 'opacity-80' : ''
            }`}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-light-on-surface-variant">
            Sin imagen
          </div>
        )}

        {product.isSoldOut ? (
          <span
            role="status"
            className="absolute top-2.5 left-2.5 md:top-3 md:left-3 inline-flex items-center rounded-full bg-light-tertiary-container text-light-on-tertiary-container px-2.5 py-0.5 font-label text-xs font-medium"
          >
            Agotado
          </span>
        ) : null}
      </div>

      <div className="p-3 md:p-4 flex-1 flex flex-col justify-between gap-2">
        <div className="flex flex-col gap-1">
          <span className="font-label text-xs font-medium text-light-on-surface-variant">
            {product.category}
          </span>
          <h2 className="font-title text-[15px] leading-[20px] font-semibold text-light-on-surface line-clamp-2 text-pretty">
            {product.name}
          </h2>
          {product.sku ? (
            <span className="font-body text-xs text-light-on-surface-variant">
              SKU: {product.sku}
            </span>
          ) : null}
        </div>

        <div className="flex items-baseline justify-between gap-1 pt-1">
          <span className="font-title text-[15px] leading-[20px] font-semibold text-light-on-surface tabular-nums">
            {formatPriceUsd(product.priceCents)}
          </span>
          <span className="font-body text-xs text-light-on-surface-variant shrink-0">
            {product.colorCount} {product.colorCount === 1 ? 'color' : 'colores'}
          </span>
        </div>
      </div>
    </Link>
  );
}
