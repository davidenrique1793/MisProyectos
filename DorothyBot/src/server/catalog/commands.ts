import { getServiceDb } from '../db';
import { AppError, mapPostgresError } from '../errors';
import type { ProductStatus } from './types';

async function callRpc<T>(fnName: string, params: Record<string, unknown>): Promise<T> {
  const db = getServiceDb();
  const { data, error } = await db.rpc(fnName, params);
  if (error) {
    throw mapPostgresError(error);
  }
  return data as T;
}

export interface AdjustStockResult {
  variant_id: string;
  stock: number;
  stock_version: number;
  product_version: number;
}

export async function adjustVariantStock(params: {
  userId: number;
  updateId: number;
  variantId: string;
  delta: number;
  expectedStockVersion?: number | null;
}): Promise<AdjustStockResult> {
  if (!Number.isInteger(params.delta) || params.delta === 0) {
    throw new AppError('STOCK_INVALID');
  }
  return callRpc<AdjustStockResult>('variant_adjust_stock', {
    p_user_id: params.userId,
    p_update_id: params.updateId,
    p_variant_id: params.variantId,
    p_delta: params.delta,
    p_expected_stock_version: params.expectedStockVersion ?? null,
  });
}

export interface ProductMutationResult {
  product_id: string;
  version: number;
  status: ProductStatus;
}

export async function createProductDraft(params: {
  userId: number;
  updateId: number;
  name: string;
  priceCents: number;
  category: string;
  description?: string | null;
  sku?: string | null;
}): Promise<ProductMutationResult> {
  return callRpc<ProductMutationResult>('product_create_draft', {
    p_user_id: params.userId,
    p_update_id: params.updateId,
    p_name: params.name,
    p_price_cents: params.priceCents,
    p_category: params.category,
    p_description: params.description ?? null,
    p_sku: params.sku ?? null,
  });
}

export async function updateProductFields(params: {
  userId: number;
  updateId: number;
  productId: string;
  expectedVersion: number;
  name?: string | null;
  priceCents?: number | null;
  category?: string | null;
  description?: string | null;
  sku?: string | null;
  clearDescription?: boolean;
  clearSku?: boolean;
}): Promise<ProductMutationResult> {
  return callRpc<ProductMutationResult>('product_update_fields', {
    p_user_id: params.userId,
    p_update_id: params.updateId,
    p_product_id: params.productId,
    p_expected_version: params.expectedVersion,
    p_name: params.name ?? null,
    p_price_cents: params.priceCents ?? null,
    p_category: params.category ?? null,
    p_description: params.description ?? null,
    p_sku: params.sku ?? null,
    p_clear_description: params.clearDescription ?? false,
    p_clear_sku: params.clearSku ?? false,
  });
}

export async function addDraftColor(params: {
  userId: number;
  updateId: number;
  productId: string;
  expectedVersion: number;
  colorName: string;
}): Promise<{ color_id: string; product_id: string; product_version: number }> {
  return callRpc('product_add_color', {
    p_user_id: params.userId,
    p_update_id: params.updateId,
    p_product_id: params.productId,
    p_expected_version: params.expectedVersion,
    p_color_name: params.colorName,
  });
}

export async function addPublishedColor(params: {
  userId: number;
  updateId: number;
  productId: string;
  expectedVersion: number;
  colorName: string;
  storagePath: string;
  mimeType: string;
  width: number;
  height: number;
  bytes: number;
  size: string;
  initialStock: number;
}): Promise<{
  color_id: string;
  variant_id: string;
  product_id: string;
  product_version: number;
}> {
  return callRpc('product_add_published_color', {
    p_user_id: params.userId,
    p_update_id: params.updateId,
    p_product_id: params.productId,
    p_expected_version: params.expectedVersion,
    p_color_name: params.colorName,
    p_storage_path: params.storagePath,
    p_mime_type: params.mimeType,
    p_width: params.width,
    p_height: params.height,
    p_bytes: params.bytes,
    p_size: params.size,
    p_initial_stock: params.initialStock,
  });
}

export async function addColorVariant(params: {
  userId: number;
  updateId: number;
  colorId: string;
  expectedProductVersion: number;
  size: string;
  initialStock?: number;
}): Promise<{
  variant_id: string;
  color_id: string;
  product_id: string;
  stock: number;
  stock_version: number;
  product_version: number;
}> {
  return callRpc('color_add_variant', {
    p_user_id: params.userId,
    p_update_id: params.updateId,
    p_color_id: params.colorId,
    p_expected_product_version: params.expectedProductVersion,
    p_size: params.size,
    p_initial_stock: params.initialStock ?? 0,
  });
}

export async function setColorImage(params: {
  userId: number;
  updateId: number;
  colorId: string;
  expectedProductVersion: number;
  storagePath: string;
  mimeType: string;
  width: number;
  height: number;
  bytes: number;
}): Promise<{
  image_id: string;
  storage_path: string;
  replaced_image_id: string | null;
  product_id: string;
  product_version: number;
}> {
  return callRpc('color_set_image', {
    p_user_id: params.userId,
    p_update_id: params.updateId,
    p_color_id: params.colorId,
    p_expected_product_version: params.expectedProductVersion,
    p_storage_path: params.storagePath,
    p_mime_type: params.mimeType,
    p_width: params.width,
    p_height: params.height,
    p_bytes: params.bytes,
  });
}

export async function publishProduct(params: {
  userId: number;
  updateId: number;
  productId: string;
  expectedVersion: number;
}): Promise<ProductMutationResult> {
  return callRpc<ProductMutationResult>('product_publish', {
    p_user_id: params.userId,
    p_update_id: params.updateId,
    p_product_id: params.productId,
    p_expected_version: params.expectedVersion,
  });
}

export async function deactivateProduct(params: {
  userId: number;
  updateId: number;
  productId: string;
  expectedVersion: number;
}): Promise<ProductMutationResult> {
  return callRpc<ProductMutationResult>('product_deactivate', {
    p_user_id: params.userId,
    p_update_id: params.updateId,
    p_product_id: params.productId,
    p_expected_version: params.expectedVersion,
  });
}

export async function createConfirmationToken(params: {
  userId: number;
  updateId: number;
  action: 'discard_draft' | 'delete_product';
  entityId: string;
  expectedVersion: number;
}): Promise<{ token: string; expires_at: string }> {
  return callRpc('confirmation_create', {
    p_user_id: params.userId,
    p_update_id: params.updateId,
    p_action: params.action,
    p_entity_type: 'product',
    p_entity_id: params.entityId,
    p_expected_version: params.expectedVersion,
  });
}

export async function discardDraftProduct(params: {
  userId: number;
  updateId: number;
  productId: string;
  token: string;
}): Promise<{ product_id: string; discarded: boolean }> {
  return callRpc('product_discard_draft', {
    p_user_id: params.userId,
    p_update_id: params.updateId,
    p_product_id: params.productId,
    p_token: params.token,
  });
}

export async function deleteProductPermanently(params: {
  userId: number;
  updateId: number;
  productId: string;
  token: string;
}): Promise<{ product_id: string; deleted: boolean }> {
  return callRpc('product_delete_permanent', {
    p_user_id: params.userId,
    p_update_id: params.updateId,
    p_product_id: params.productId,
    p_token: params.token,
  });
}
