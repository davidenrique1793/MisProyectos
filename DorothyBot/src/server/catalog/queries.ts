import { unstable_cache } from 'next/cache';
import { getAnonDb, getServiceDb } from '../db';
import { getPublicEnv } from '../env';
import { LIMITS } from '../limits';
import type {
  AdminColor,
  AdminImage,
  AdminProductDetail,
  AdminProductListItem,
  AdminVariant,
  ProductStatus,
  PublicColor,
  PublicImage,
  PublicProductDetail,
  PublicProductSummary,
  PublicVariant,
} from './types';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function buildPublicImageUrl(storagePath: string): string {
  const { supabaseUrl } = getPublicEnv();
  const base = supabaseUrl.replace(/\/+$/, '');
  const cleanPath = storagePath.replace(/^\/+/, '');
  return `${base}/storage/v1/object/public/${LIMITS.STORAGE_BUCKET}/${cleanPath}`;
}

export function sanitizeSearchQuery(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .slice(0, LIMITS.MAX_SEARCH_QUERY_LENGTH)
    .replace(/[,()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCategoryFilter(raw?: string | null): string {
  if (!raw) return '';
  return raw.trim().slice(0, 80).replace(/\s+/g, ' ').toLowerCase();
}

export function clampCatalogPage(raw?: number | string | null): number {
  const parsed = typeof raw === 'number' ? raw : Number.parseInt(String(raw ?? '1'), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return Math.min(Math.floor(parsed), LIMITS.CATALOG_MAX_PAGE);
}

function escapePostgrestLike(input: string): string {
  return input.replace(/[\\%_]/g, (match) => `\\${match}`);
}

interface RawPublicVariant {
  id: string;
  size: string;
  is_available: boolean;
}

interface RawPublicImage {
  id: string;
  storage_path: string;
  mime_type: string;
  width: number;
  height: number;
}

interface RawPublicColor {
  id: string;
  name: string;
  sort_order: number;
  image_assets: RawPublicImage[] | null;
  product_variants: RawPublicVariant[] | null;
}

interface RawPublicProduct {
  id: string;
  sku: string | null;
  name: string;
  description?: string | null;
  category: string;
  price_cents: number;
  published_at: string | null;
  product_colors: RawPublicColor[] | null;
}

function mapPublicImage(img: RawPublicImage | undefined): PublicImage | null {
  if (!img) return null;
  return {
    id: img.id,
    url: buildPublicImageUrl(img.storage_path),
    width: img.width,
    height: img.height,
    mimeType: img.mime_type,
  };
}

function mapPublicColors(rawColors: RawPublicColor[] | null): PublicColor[] {
  const colors = [...(rawColors ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  return colors.map((c) => {
    const variants: PublicVariant[] = (c.product_variants ?? []).map((v) => ({
      id: v.id,
      size: v.size,
      isAvailable: v.is_available,
    }));
    const firstImage = c.image_assets?.[0];
    return {
      id: c.id,
      name: c.name,
      sortOrder: c.sort_order,
      image: mapPublicImage(firstImage),
      variants,
    };
  });
}

function computeIsSoldOut(colors: PublicColor[]): boolean {
  const allVariants = colors.flatMap((c) => c.variants);
  if (allVariants.length === 0) return true;
  return allVariants.every((v) => !v.isAvailable);
}

async function fetchPublicCategoriesUncached(): Promise<string[]> {
  const db = getAnonDb();
  const { data, error } = await db
    .from('products')
    .select('category, category_normalized')
    .eq('status', 'published')
    .order('category', { ascending: true })
    .limit(LIMITS.MAX_PRODUCTS);

  if (error) {
    throw error;
  }

  const byNorm = new Map<string, string>();
  for (const row of data ?? []) {
    const norm = String(row.category_normalized ?? '');
    const label = String(row.category ?? '');
    if (norm && label && !byNorm.has(norm)) {
      byNorm.set(norm, label);
    }
  }
  return Array.from(byNorm.values()).sort((a, b) => a.localeCompare(b, 'es'));
}

export const listPublicCategories = unstable_cache(
  fetchPublicCategoriesUncached,
  ['public-catalog-categories'],
  {
    tags: [LIMITS.CATALOG_CACHE_TAG],
    revalidate: LIMITS.CATALOG_REVALIDATE_SECONDS,
  }
);

export interface CatalogListResult {
  items: PublicProductSummary[];
  page: number;
  totalPages: number;
  totalCount: number;
  categories: string[];
}

async function fetchPublicCatalogUncached(
  q: string,
  categoryNormalized: string,
  page: number
): Promise<CatalogListResult> {
  const db = getAnonDb();
  const from = (page - 1) * LIMITS.CATALOG_PAGE_SIZE;
  const to = from + LIMITS.CATALOG_PAGE_SIZE - 1;

  let query = db
    .from('products')
    .select(
      `
        id,
        sku,
        name,
        category,
        price_cents,
        published_at,
        product_colors (
          id,
          name,
          sort_order,
          image_assets (
            id,
            storage_path,
            mime_type,
            width,
            height
          ),
          product_variants (
            id,
            size,
            is_available
          )
        )
      `,
      { count: 'exact' }
    )
    .eq('status', 'published')
    .order('published_at', { ascending: false, nullsFirst: false })
    .order('id', { ascending: false })
    .range(from, to);

  if (categoryNormalized) {
    query = query.eq('category_normalized', categoryNormalized);
  }

  if (q) {
    const escaped = escapePostgrestLike(q);
    query = query.or(
      `name.ilike.%${escaped}%,sku.ilike.%${escaped}%,category.ilike.%${escaped}%`
    );
  }

  const [{ data, count, error }, categories] = await Promise.all([
    query,
    listPublicCategories(),
  ]);

  if (error) {
    throw error;
  }

  const rows = (data ?? []) as unknown as RawPublicProduct[];
  const items: PublicProductSummary[] = rows.map((row) => {
    const colors = mapPublicColors(row.product_colors);
    const coverImage = colors.find((c) => c.image !== null)?.image ?? null;
    return {
      id: row.id,
      sku: row.sku,
      name: row.name,
      category: row.category,
      priceCents: row.price_cents,
      publishedAt: row.published_at,
      isSoldOut: computeIsSoldOut(colors),
      coverImage,
      colorCount: colors.length,
    };
  });

  const totalCount = count ?? items.length;
  const totalPages = Math.min(
    LIMITS.CATALOG_MAX_PAGE,
    Math.max(1, Math.ceil(totalCount / LIMITS.CATALOG_PAGE_SIZE))
  );

  return {
    items,
    page,
    totalPages,
    totalCount,
    categories,
  };
}

const fetchDefaultCatalogCached = unstable_cache(
  async (page: number) => fetchPublicCatalogUncached('', '', page),
  ['public-catalog-default-list'],
  {
    tags: [LIMITS.CATALOG_CACHE_TAG],
    revalidate: LIMITS.CATALOG_REVALIDATE_SECONDS,
  }
);

/**
 * Queries published catalog products using the anon key + RLS.
 * Unfiltered pages use Next.js cache tagged with 'catalog' (5-min fallback).
 * Search and category filters bypass cache per term to avoid unbounded cache keys.
 */
export async function listPublicCatalog(params: {
  q?: string | null;
  category?: string | null;
  page?: number | string | null;
}): Promise<CatalogListResult> {
  const q = sanitizeSearchQuery(params.q);
  const category = normalizeCategoryFilter(params.category);
  const page = clampCatalogPage(params.page);

  if (!q && !category) {
    return fetchDefaultCatalogCached(page);
  }

  return fetchPublicCatalogUncached(q, category, page);
}

async function fetchPublicProductDetailUncached(
  productId: string
): Promise<PublicProductDetail | null> {
  if (!UUID_REGEX.test(productId)) {
    return null;
  }

  const db = getAnonDb();
  const { data, error } = await db
    .from('products')
    .select(
      `
        id,
        sku,
        name,
        description,
        category,
        price_cents,
        published_at,
        product_colors (
          id,
          name,
          sort_order,
          image_assets (
            id,
            storage_path,
            mime_type,
            width,
            height
          ),
          product_variants (
            id,
            size,
            is_available
          )
        )
      `
    )
    .eq('id', productId)
    .eq('status', 'published')
    .maybeSingle();

  if (error) {
    throw error;
  }
  if (!data) {
    return null;
  }

  const row = data as unknown as RawPublicProduct;
  const colors = mapPublicColors(row.product_colors);

  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    description: row.description ?? null,
    category: row.category,
    priceCents: row.price_cents,
    publishedAt: row.published_at,
    isSoldOut: computeIsSoldOut(colors),
    colors,
  };
}

export const getPublicProductDetail = unstable_cache(
  fetchPublicProductDetailUncached,
  ['public-catalog-product-detail'],
  {
    tags: [LIMITS.CATALOG_CACHE_TAG],
    revalidate: LIMITS.CATALOG_REVALIDATE_SECONDS,
  }
);

// ---------------------------------------------------------------------------
// Admin queries (service_role only, used by the Telegram bot)
// ---------------------------------------------------------------------------

export async function isAdminActive(telegramUserId: number): Promise<boolean> {
  const db = getServiceDb();
  const { data, error } = await db
    .from('admin_users')
    .select('telegram_user_id')
    .eq('telegram_user_id', telegramUserId)
    .eq('is_active', true)
    .maybeSingle();

  if (error) {
    throw error;
  }
  return Boolean(data);
}

export async function listAdminProducts(
  status?: ProductStatus,
  search?: string
): Promise<AdminProductListItem[]> {
  const db = getServiceDb();
  let query = db
    .from('products')
    .select('id, sku, name, category, price_cents, status, version, updated_at')
    .order('updated_at', { ascending: false })
    .limit(LIMITS.MAX_PRODUCTS);

  if (status) {
    query = query.eq('status', status);
  }

  const cleanSearch = sanitizeSearchQuery(search);
  if (cleanSearch) {
    const escaped = escapePostgrestLike(cleanSearch);
    query = query.or(
      `name.ilike.%${escaped}%,sku.ilike.%${escaped}%,category.ilike.%${escaped}%`
    );
  }

  const { data, error } = await query;
  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => ({
    id: row.id as string,
    sku: (row.sku as string | null) ?? null,
    name: row.name as string,
    category: row.category as string,
    priceCents: row.price_cents as number,
    status: row.status as ProductStatus,
    version: row.version as number,
    updatedAt: row.updated_at as string,
  }));
}

interface RawAdminVariant {
  id: string;
  color_id: string;
  size: string;
  stock: number;
  stock_version: number;
  is_available: boolean;
}

interface RawAdminImage {
  id: string;
  storage_path: string;
  mime_type: string;
  width: number;
  height: number;
  bytes: number;
  status: string;
}

interface RawAdminColor {
  id: string;
  product_id: string;
  name: string;
  sort_order: number;
  image_assets: RawAdminImage[] | null;
  product_variants: RawAdminVariant[] | null;
}

interface RawAdminProduct {
  id: string;
  sku: string | null;
  name: string;
  description: string | null;
  category: string;
  price_cents: number;
  status: ProductStatus;
  version: number;
  published_at: string | null;
  updated_at: string;
  product_colors: RawAdminColor[] | null;
}

export async function getAdminProductDetail(
  productId: string
): Promise<AdminProductDetail | null> {
  if (!UUID_REGEX.test(productId)) {
    return null;
  }

  const db = getServiceDb();
  const { data, error } = await db
    .from('products')
    .select(
      `
        id,
        sku,
        name,
        description,
        category,
        price_cents,
        status,
        version,
        published_at,
        updated_at,
        product_colors (
          id,
          product_id,
          name,
          sort_order,
          image_assets (
            id,
            storage_path,
            mime_type,
            width,
            height,
            bytes,
            status
          ),
          product_variants (
            id,
            color_id,
            size,
            stock,
            stock_version,
            is_available
          )
        )
      `
    )
    .eq('id', productId)
    .maybeSingle();

  if (error) {
    throw error;
  }
  if (!data) {
    return null;
  }

  const row = data as unknown as RawAdminProduct;
  const colors: AdminColor[] = [...(row.product_colors ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((c) => {
      const activeRaw = (c.image_assets ?? []).find((img) => img.status === 'active');
      const activeImage: AdminImage | null = activeRaw
        ? {
            id: activeRaw.id,
            storagePath: activeRaw.storage_path,
            url: buildPublicImageUrl(activeRaw.storage_path),
            mimeType: activeRaw.mime_type,
            width: activeRaw.width,
            height: activeRaw.height,
            bytes: activeRaw.bytes,
          }
        : null;
      const variants: AdminVariant[] = (c.product_variants ?? []).map((v) => ({
        id: v.id,
        colorId: v.color_id,
        size: v.size,
        stock: v.stock,
        stockVersion: v.stock_version,
        isAvailable: v.is_available,
      }));
      return {
        id: c.id,
        productId: c.product_id,
        name: c.name,
        sortOrder: c.sort_order,
        activeImage,
        variants,
      };
    });

  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    description: row.description,
    category: row.category,
    priceCents: row.price_cents,
    status: row.status,
    version: row.version,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
    colors,
  };
}

export async function getAdminVariantSummary(variantId: string): Promise<{
  productId: string;
  productName: string;
  productVersion: number;
  colorId: string;
  colorName: string;
  variant: AdminVariant;
} | null> {
  if (!UUID_REGEX.test(variantId)) {
    return null;
  }

  const db = getServiceDb();
  const { data, error } = await db
    .from('product_variants')
    .select(
      `
        id,
        color_id,
        size,
        stock,
        stock_version,
        is_available,
        product_colors!inner (
          id,
          name,
          product_id,
          products!inner (
            id,
            name,
            version
          )
        )
      `
    )
    .eq('id', variantId)
    .maybeSingle();

  if (error) {
    throw error;
  }
  if (!data) {
    return null;
  }

  const colorJoin = data.product_colors as unknown as {
    id: string;
    name: string;
    product_id: string;
    products: { id: string; name: string; version: number };
  };

  return {
    productId: colorJoin.products.id,
    productName: colorJoin.products.name,
    productVersion: colorJoin.products.version,
    colorId: colorJoin.id,
    colorName: colorJoin.name,
    variant: {
      id: data.id as string,
      colorId: data.color_id as string,
      size: data.size as string,
      stock: data.stock as number,
      stockVersion: data.stock_version as number,
      isAvailable: data.is_available as boolean,
    },
  };
}
