import { InlineKeyboard } from 'grammy';
import type {
  AdminColor,
  AdminProductDetail,
  AdminProductListItem,
  AdminVariant,
  ProductStatus,
} from '../catalog/types';
import { LIMITS } from '../limits';

export function buildMainMenuKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text('⚡ Bajar stock rápido', 'm:fast')
    .text('🔍 Buscar', 'm:srch')
    .row()
    .text('➕ Nuevo producto', 'm:new')
    .row()
    .text('📦 Publicados', 'm:list:pub:1')
    .text('📝 Borradores', 'm:list:dft:1')
    .row()
    .text('⏸️ Desactivados', 'm:list:off:1');
}

export function buildCancelFlowKeyboard(backCallback = 'm:menu'): InlineKeyboard {
  return new InlineKeyboard().text('❌ Cancelar', backCallback);
}

export function buildSkipOptionalKeyboard(
  skipCallback: string,
  cancelCallback = 'm:menu'
): InlineKeyboard {
  return new InlineKeyboard()
    .text('⏭️ Omitir', skipCallback)
    .text('❌ Cancelar', cancelCallback);
}

export function buildProductListKeyboard(params: {
  items: AdminProductListItem[];
  filterKey: 'pub' | 'dft' | 'off';
  page: number;
  totalPages: number;
}): InlineKeyboard {
  const kb = new InlineKeyboard();
  kb.text('🔍 Buscar aquí', `m:srch:${params.filterKey}`).row();

  for (const item of params.items) {
    const icon =
      item.status === 'published' ? '🟢' : item.status === 'draft' ? '🟡' : '⏸️';
    const label = `${icon} ${item.name.slice(0, 28)} ($${(item.priceCents / 100).toFixed(2)})`;
    kb.text(label, `p:view:${item.id}`).row();
  }

  if (params.totalPages > 1) {
    if (params.page > 1) {
      kb.text('⬅️ Anterior', `m:list:${params.filterKey}:${params.page - 1}`);
    }
    if (params.page < params.totalPages) {
      kb.text('Siguiente ➡️', `m:list:${params.filterKey}:${params.page + 1}`);
    }
    kb.row();
  }

  kb.text('⬅️ Menú principal', 'm:menu');
  return kb;
}

export function buildSearchResultsKeyboard(params: {
  items: AdminProductListItem[];
  mode: 'view' | 'quick_stock';
  cancelCallback?: string;
}): InlineKeyboard {
  const kb = new InlineKeyboard();
  for (const item of params.items) {
    const icon =
      item.status === 'published' ? '🟢' : item.status === 'draft' ? '🟡' : '⏸️';
    const prefix = params.mode === 'quick_stock' ? '⚡ ' : '';
    const label = `${prefix}${icon} ${item.name.slice(0, 26)} ($${(item.priceCents / 100).toFixed(2)})`;
    const target =
      params.mode === 'quick_stock' ? `p:qstk:${item.id}:1` : `p:view:${item.id}`;
    kb.text(label, target).row();
  }
  kb.text('🔍 Nueva búsqueda', params.mode === 'quick_stock' ? 'm:fast' : 'm:srch')
    .text('🏠 Menú', params.cancelCallback ?? 'm:menu');
  return kb;
}

export function buildProductPanelKeyboard(product: AdminProductDetail): InlineKeyboard {
  const kb = new InlineKeyboard();
  const hasVariants = product.colors.some((c) => c.variants.length > 0);

  if (hasVariants) {
    kb.text('⚡ Stock rápido (bajar / ajustar)', `p:qstk:${product.id}:1`).row();
  }

  for (const color of product.colors) {
    const imgIcon = color.activeImage ? '🖼️' : '⚠️';
    const sizesCount = color.variants.length;
    kb.text(`${imgIcon} ${color.name} (${sizesCount} tallas)`, `c:view:${color.id}`).row();
  }

  if (product.colors.length < LIMITS.MAX_COLORS_PER_PRODUCT) {
    kb.text('🎨 Añadir color', `c:add:${product.id}`);
  }
  kb.text('✏️ Editar ficha', `p:edit:${product.id}`).row();

  if (product.status === 'draft' || product.status === 'deactivated') {
    kb.text('🚀 Publicar', `p:pub:${product.id}:${product.version}`);
  }
  if (product.status === 'published') {
    kb.text('⏸️ Desactivar', `p:off:${product.id}:${product.version}`);
  }

  if (product.status === 'draft') {
    kb.text('🗑️ Descartar borrador', `p:dask:${product.id}:${product.version}`).row();
  } else if (product.status === 'deactivated') {
    kb.text('🗑️ Eliminar definitivo', `p:dask:${product.id}:${product.version}`).row();
  } else {
    kb.row();
  }

  const backFilter: Record<ProductStatus, string> = {
    published: 'm:list:pub:1',
    draft: 'm:list:dft:1',
    deactivated: 'm:list:off:1',
  };
  kb.text('⬅️ Lista', backFilter[product.status]).text('🏠 Menú', 'm:menu');
  return kb;
}

export function buildEditProductKeyboard(product: AdminProductDetail): InlineKeyboard {
  const v = product.version;
  const id = product.id;
  return new InlineKeyboard()
    .text('Nombre', `p:ef:name:${id}:${v}`)
    .text('Precio USD', `p:ef:prc:${id}:${v}`)
    .row()
    .text('Categoría', `p:ef:cat:${id}:${v}`)
    .text('Descripción', `p:ef:dsc:${id}:${v}`)
    .row()
    .text('SKU', `p:ef:sku:${id}:${v}`)
    .text('⬅️ Volver', `p:view:${id}`);
}

export function buildColorPanelKeyboard(
  color: AdminColor,
  productId: string
): InlineKeyboard {
  const kb = new InlineKeyboard();

  for (const variant of color.variants) {
    const stockBadge = variant.stock > 0 ? `${variant.stock} u.` : 'Agotado';
    kb.text(`📏 ${variant.size} (${stockBadge})`, `v:view:${variant.id}`).row();
  }

  kb.text(color.activeImage ? '🖼️ Cambiar foto' : '🖼️ Subir foto', `c:img:${color.id}`);
  if (color.variants.length < LIMITS.MAX_SIZES_PER_COLOR) {
    kb.text('➕ Añadir talla', `c:sadd:${color.id}`);
  }
  kb.row();
  kb.text('⬅️ Volver al producto', `p:view:${productId}`);
  return kb;
}

export function buildVariantStockKeyboard(params: {
  variant: AdminVariant;
  colorId: string;
}): InlineKeyboard {
  const id = params.variant.id;
  const ver = params.variant.stockVersion;
  return new InlineKeyboard()
    .text('-5', `v:adj:${id}:-5`)
    .text('-1', `v:adj:${id}:-1`)
    .text('+1', `v:adj:${id}:1`)
    .text('+5', `v:adj:${id}:5`)
    .row()
    .text('✏️ Fijar cantidad', `v:set:${id}:${ver}`)
    .row()
    .text('⬅️ Volver al color', `c:view:${params.colorId}`);
}

export function buildDestructiveConfirmKeyboard(params: {
  token: string;
  productId: string;
  actionLabel: string;
}): InlineKeyboard {
  return new InlineKeyboard()
    .text(`⚠️ Confirmar ${params.actionLabel}`, `p:dcfm:${params.token}`)
    .row()
    .text('Cancelar', `p:view:${params.productId}`);
}

export interface QuickStockEntry {
  colorName: string;
  variant: AdminVariant;
}

export function buildQuickStockMatrixKeyboard(params: {
  productId: string;
  entries: QuickStockEntry[];
  page: number;
  totalPages: number;
}): InlineKeyboard {
  const kb = new InlineKeyboard();

  for (const entry of params.entries) {
    const { variant, colorName } = entry;
    const stockTxt = variant.stock > 0 ? `${variant.stock} u.` : 'Agotado';
    const label = `${colorName.slice(0, 14)} · ${variant.size} (${stockTxt})`;
    kb.text(label, `v:view:${variant.id}`).row();
    kb.text('-5', `q:adj:${variant.id}:-5:${params.page}`)
      .text('-1', `q:adj:${variant.id}:-1:${params.page}`)
      .text('+1', `q:adj:${variant.id}:1:${params.page}`)
      .text('✏️', `q:set:${variant.id}:${variant.stockVersion}:${params.page}`)
      .row();
  }

  if (params.totalPages > 1) {
    if (params.page > 1) {
      kb.text('⬅️ Ant.', `p:qstk:${params.productId}:${params.page - 1}`);
    }
    if (params.page < params.totalPages) {
      kb.text('Sig. ➡️', `p:qstk:${params.productId}:${params.page + 1}`);
    }
    kb.row();
  }

  kb.text('🔍 Otro producto', 'm:fast')
    .text('📦 Ficha', `p:view:${params.productId}`)
    .text('🏠 Menú', 'm:menu');
  return kb;
}
