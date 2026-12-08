'use client';

import Image from 'next/image';
import { useState } from 'react';
import {
  formatPriceUsd,
  type PublicProductDetail,
} from '@/server/catalog/types';

interface VariantPickerProps {
  product: PublicProductDetail;
  whatsappNumber: string;
}

const COLOR_SWATCH_MAP: Record<string, string> = {
  salvia: '#5E8B7E',
  verde: '#5E8B7E',
  musgo: '#507D70',
  oliva: '#6B7F59',
  menta: '#A1D0C1',
  arena: '#D8E2DF',
  beige: '#E3D8C8',
  crema: '#EFE8DC',
  marfil: '#F5F2EB',
  blanco: '#FFFFFF',
  niebla: '#A7C7E7',
  azul: '#42617D',
  celeste: '#A7C7E7',
  marino: '#23323A',
  rosa: '#E8AEB7',
  rosado: '#E8AEB7',
  vino: '#7D4F57',
  rojo: '#B84A4A',
  negro: '#2F3E46',
  gris: '#8A938F',
  pizarra: '#49585F',
  cafe: '#6F5544',
  marron: '#6F5544',
  amarillo: '#E6C775',
  naranja: '#D98A5C',
  lila: '#C7B8D6',
  morado: '#6E5A82',
};

function resolveColorSwatch(colorName: string): string {
  const normalized = colorName
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  for (const [key, hex] of Object.entries(COLOR_SWATCH_MAP)) {
    if (normalized === key || normalized.includes(key)) {
      return hex;
    }
  }
  return '#CEDAD7';
}

export function VariantPicker({ product, whatsappNumber }: VariantPickerProps) {
  const [selectedColorId, setSelectedColorId] = useState<string>(
    product.colors[0]?.id ?? ''
  );

  const activeColor =
    product.colors.find((c) => c.id === selectedColorId) ??
    product.colors[0] ??
    null;

  const colorHasStock = activeColor
    ? activeColor.variants.some((v) => v.isAvailable)
    : false;

  const cleanPhone = whatsappNumber.replace(/[^\d]/g, '');
  const skuSegment = product.sku ? ` (SKU: ${product.sku})` : '';
  const colorSegment = activeColor ? ` en color ${activeColor.name}` : '';
  const whatsappMessage = `Hola, quisiera consultar por la prenda ${product.name}${skuSegment}${colorSegment}.`;
  const whatsappHref = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(whatsappMessage)}`
    : null;

  return (
    <article className="rounded-[20px] bg-light-surface-container-lowest border border-light-outline-variant p-4 md:p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-start">
      {/* Left column: single 4:5 photo for the selected color */}
      <div className="relative aspect-[4/5] w-full rounded-[16px] bg-light-surface-container-low overflow-hidden border border-light-outline-variant">
        {activeColor?.image ? (
          <Image
            src={activeColor.image.url}
            alt={`${product.name} en color ${activeColor.name}`}
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 50vw"
            className={`object-cover transition-opacity duration-150 ease-out ${
              product.isSoldOut ? 'opacity-80' : ''
            }`}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-light-on-surface-variant">
            Sin imagen disponible
          </div>
        )}

        {product.isSoldOut ? (
          <span
            role="status"
            className="absolute top-3 left-3 inline-flex items-center rounded-full bg-light-tertiary-container text-light-on-tertiary-container px-3 py-1 font-label text-xs font-medium"
          >
            Agotado
          </span>
        ) : null}
      </div>

      {/* Right column: header, color selector, sizes, and WhatsApp inquiry */}
      <div className="flex flex-col gap-6 lg:pt-2">
        <header className="flex flex-col gap-2 border-b border-light-outline-variant pb-4 lg:pb-6">
          <span className="font-label text-xs font-medium text-light-on-surface-variant">
            {product.category}
            {product.sku ? ` · SKU: ${product.sku}` : ''}
          </span>

          <h1 className="font-display text-[28px] leading-[34px] lg:text-[36px] lg:leading-[44px] tracking-[-0.02em] font-semibold text-light-on-surface text-balance">
            {product.name}
          </h1>

          {product.description ? (
            <p className="font-body text-sm lg:text-base text-light-on-surface-variant text-pretty max-w-prose">
              {product.description}
            </p>
          ) : null}

          <div className="flex items-center gap-3 pt-1 lg:pt-2">
            <span className="font-headline text-[22px] leading-[28px] lg:text-[28px] lg:leading-[34px] font-semibold text-light-on-surface tabular-nums">
              {formatPriceUsd(product.priceCents)}
            </span>
            {product.isSoldOut ? (
              <span className="inline-flex items-center rounded-full bg-light-tertiary-container text-light-on-tertiary-container px-3 py-0.5 font-label text-xs font-medium">
                Agotado
              </span>
            ) : null}
          </div>
        </header>

        {!activeColor ? (
          <p className="font-body text-sm text-light-on-surface-variant">
            Este producto no tiene variantes registradas.
          </p>
        ) : (
          <>
            {/* Color selector */}
            <section aria-label="Selector de color" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-baseline gap-1">
                  <span className="font-label text-sm font-medium text-light-on-surface">
                    Color:
                  </span>
                  <span className="font-body text-sm text-light-on-surface-variant">
                    {activeColor.name}
                  </span>
                </div>

                <span
                  role="status"
                  className={`inline-flex items-center rounded-full px-3 py-1 font-label text-xs font-medium ${
                    colorHasStock
                      ? 'bg-light-surface-container-low border border-light-outline-variant text-light-primary'
                      : 'bg-light-tertiary-container text-light-on-tertiary-container'
                  }`}
                >
                  {colorHasStock ? 'Disponible' : 'Agotado en este color'}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {product.colors.map((color) => {
                  const selected = color.id === activeColor.id;
                  const available = color.variants.some((v) => v.isAvailable);
                  const swatchHex = resolveColorSwatch(color.name);
                  return (
                    <button
                      key={color.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setSelectedColorId(color.id)}
                      className={`inline-flex items-center gap-2 rounded-full px-3.5 md:px-4 py-2 font-label text-xs font-medium transition-colors duration-150 ease-out cursor-pointer ${
                        selected
                          ? 'bg-light-primary text-light-on-primary'
                          : `bg-light-surface-container-lowest border border-light-outline-variant hover:bg-light-surface-container-low ${
                              available
                                ? 'text-light-on-surface'
                                : 'text-light-on-surface-variant'
                            }`
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: swatchHex }}
                        className={`w-3 h-3 rounded-full border ${
                          selected
                            ? 'border-light-on-primary/40'
                            : 'border-light-outline-variant'
                        }`}
                      />
                      <span>
                        {color.name}
                        {!available ? ' (Agotado)' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Size availability grid */}
            <section
              aria-label="Disponibilidad por talla"
              className="flex flex-col gap-3"
            >
              <span className="font-label text-sm font-medium text-light-on-surface">
                Tallas disponibles
              </span>

              {activeColor.variants.length === 0 ? (
                <p className="font-body text-sm text-light-on-surface-variant">
                  Sin tallas registradas.
                </p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {activeColor.variants.map((variant) => (
                    <div
                      key={variant.id}
                      className={`rounded-[12px] border border-light-outline-variant px-2 py-2.5 lg:py-3 flex flex-col items-center gap-0.5 ${
                        variant.isAvailable
                          ? 'bg-light-surface-container-lowest'
                          : 'bg-light-surface-container-low'
                      }`}
                    >
                      <span
                        className={`font-title text-[15px] leading-[20px] font-semibold ${
                          variant.isAvailable
                            ? 'text-light-on-surface'
                            : 'text-light-on-surface-variant line-through'
                        }`}
                      >
                        {variant.size}
                      </span>
                      <span
                        className={`font-label text-xs font-medium ${
                          variant.isAvailable
                            ? 'text-light-primary'
                            : 'text-light-on-surface-variant'
                        }`}
                      >
                        {variant.isAvailable ? 'Disponible' : 'Agotado'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* Direct WhatsApp inquiry */}
        {whatsappHref ? (
          <div className="pt-3 border-t border-light-outline-variant flex items-center justify-between gap-3">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-light-primary text-light-on-primary px-5 py-2.5 font-label text-sm font-medium transition-colors duration-150 ease-out hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <svg
                className="w-5 h-5 shrink-0 fill-current"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2m.01 1.67c2.2 0 4.26.86 5.82 2.42a8.225 8.225 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.24 8.23-1.48 0-2.93-.39-4.19-1.15l-.3-.17-3.12.82.83-3.04-.19-.31a8.18 8.18 0 0 1-1.26-4.38c0-4.54 3.7-8.25 8.24-8.25m-3.43 4.3c-.16 0-.42.06-.64.3-.22.24-.84.82-.84 2s.86 2.32.98 2.48c.12.16 1.66 2.66 4.1 3.62.57.23 1.02.36 1.37.46.58.18 1.1.16 1.52.1.46-.07 1.43-.58 1.63-1.15.2-.56.2-1.05.14-1.15-.06-.1-.22-.16-.46-.28-.24-.12-1.43-.71-1.65-.79-.22-.08-.38-.12-.54.12-.16.24-.62.79-.76.95-.14.16-.28.18-.52.06-.24-.12-1.01-.37-1.93-1.19-.71-.64-1.2-1.42-1.34-1.66-.14-.24-.01-.37.11-.49.11-.11.24-.28.36-.42.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.54-1.3-.74-1.78-.19-.47-.39-.41-.54-.42h-.46Z" />
              </svg>
              <span>Consultar por WhatsApp</span>
            </a>
          </div>
        ) : null}
      </div>
    </article>
  );
}
