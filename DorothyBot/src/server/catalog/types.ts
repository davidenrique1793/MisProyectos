export type ProductStatus = 'draft' | 'published' | 'deactivated';

export interface PublicVariant {
  id: string;
  size: string;
  isAvailable: boolean;
}

export interface PublicImage {
  id: string;
  url: string;
  width: number;
  height: number;
  mimeType: string;
}

export interface PublicColor {
  id: string;
  name: string;
  sortOrder: number;
  image: PublicImage | null;
  variants: PublicVariant[];
}

export interface PublicProductSummary {
  id: string;
  sku: string | null;
  name: string;
  category: string;
  priceCents: number;
  publishedAt: string | null;
  isSoldOut: boolean;
  coverImage: PublicImage | null;
  colorCount: number;
}

export interface PublicProductDetail {
  id: string;
  sku: string | null;
  name: string;
  description: string | null;
  category: string;
  priceCents: number;
  publishedAt: string | null;
  isSoldOut: boolean;
  colors: PublicColor[];
}

export interface AdminVariant {
  id: string;
  colorId: string;
  size: string;
  stock: number;
  stockVersion: number;
  isAvailable: boolean;
}

export interface AdminImage {
  id: string;
  storagePath: string;
  url: string;
  mimeType: string;
  width: number;
  height: number;
  bytes: number;
}

export interface AdminColor {
  id: string;
  productId: string;
  name: string;
  sortOrder: number;
  activeImage: AdminImage | null;
  variants: AdminVariant[];
}

export interface AdminProductDetail {
  id: string;
  sku: string | null;
  name: string;
  description: string | null;
  category: string;
  priceCents: number;
  status: ProductStatus;
  version: number;
  publishedAt: string | null;
  updatedAt: string;
  colors: AdminColor[];
}

export interface AdminProductListItem {
  id: string;
  sku: string | null;
  name: string;
  category: string;
  priceCents: number;
  status: ProductStatus;
  version: number;
  updatedAt: string;
}

export function formatPriceUsd(priceCents: number): string {
  const dollars = (priceCents / 100).toFixed(2);
  return `$${dollars} USD`;
}

export function formatStatusLabelEs(status: ProductStatus): string {
  switch (status) {
    case 'draft':
      return 'Borrador';
    case 'published':
      return 'Publicado';
    case 'deactivated':
      return 'Desactivado';
  }
}
