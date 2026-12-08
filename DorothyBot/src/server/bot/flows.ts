import type { Api } from 'grammy';
import type { Message } from 'grammy/types';
import { invalidateCatalogCache, retryPendingInvalidationIfDirty } from '../cache';
import {
  addColorVariant,
  addDraftColor,
  addPublishedColor,
  adjustVariantStock,
  createConfirmationToken,
  createProductDraft,
  deactivateProduct,
  deleteProductPermanently,
  discardDraftProduct,
  publishProduct,
  setColorImage,
  updateProductFields,
} from '../catalog/commands';
import {
  getAdminProductDetail,
  getAdminVariantSummary,
  listAdminProducts,
} from '../catalog/queries';
import type { ProductStatus } from '../catalog/types';
import { runBoundedCleanupSweep } from '../cleanup';
import { getServiceDb } from '../db';
import { AppError } from '../errors';
import { LIMITS } from '../limits';
import { downloadValidateAndUploadTelegramImage } from './image';
import {
  buildCancelFlowKeyboard,
  buildColorPanelKeyboard,
  buildDestructiveConfirmKeyboard,
  buildEditProductKeyboard,
  buildMainMenuKeyboard,
  buildProductListKeyboard,
  buildProductPanelKeyboard,
  buildQuickStockMatrixKeyboard,
  buildSearchResultsKeyboard,
  buildSkipOptionalKeyboard,
  buildVariantStockKeyboard,
  type QuickStockEntry,
} from './keyboards';
import { saveBotSession, type BotSession } from './update';
import {
  escapeMarkdown,
  renderColorDetailText,
  renderMainMenuView,
  renderProductDetailText,
  renderQuickStockText,
  renderVariantStockText,
  type RenderedView,
} from './views';

export interface FlowExecutionOutput {
  view: RenderedView;
  callbackAlert?: string;
}

function parsePriceToCents(raw: string): number {
  const cleaned = raw.trim().replace(/^\$/, '').replace(/,/g, '.');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    throw new AppError('PRODUCT_PRICE_INVALID');
  }
  const cents = Math.round(Number.parseFloat(cleaned) * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new AppError('PRODUCT_PRICE_INVALID');
  }
  return cents;
}

function parseNonNegativeInt(raw: string): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new AppError('STOCK_NEGATIVE', 'Ingresa un número entero mayor o igual a 0.');
  }
  const value = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000) {
    throw new AppError('STOCK_NEGATIVE', 'Cantidad fuera de rango (0 a 1,000,000).');
  }
  return value;
}

async function invalidateAfterMutation(): Promise<string | undefined> {
  const res = await invalidateCatalogCache();
  if (!res.invalidated) {
    return '⚠️ Cambio guardado, pero la publicación web quedó pendiente de invalidación de caché.';
  }
  return undefined;
}

async function runSweepSafely(): Promise<void> {
  try {
    await runBoundedCleanupSweep();
  } catch (err) {
    console.error('[flows] Cleanup sweep error', {
      message: err instanceof Error ? err.message : 'unknown',
    });
  }
}

async function buildProductView(
  productId: string,
  notice?: string
): Promise<RenderedView> {
  const product = await getAdminProductDetail(productId);
  if (!product) {
    throw new AppError('PRODUCT_NOT_FOUND');
  }
  return {
    text: renderProductDetailText(product, notice),
    keyboard: buildProductPanelKeyboard(product),
  };
}

async function buildColorView(
  colorId: string,
  notice?: string
): Promise<RenderedView> {
  const db = getServiceDb();
  const { data, error } = await db
    .from('product_colors')
    .select('product_id')
    .eq('id', colorId)
    .maybeSingle();

  if (error || !data) {
    throw new AppError('COLOR_NOT_FOUND');
  }

  const product = await getAdminProductDetail(data.product_id as string);
  if (!product) {
    throw new AppError('PRODUCT_NOT_FOUND');
  }
  const color = product.colors.find((c) => c.id === colorId);
  if (!color) {
    throw new AppError('COLOR_NOT_FOUND');
  }

  return {
    text: renderColorDetailText({
      productName: product.name,
      productStatus: product.status,
      color,
      notice,
    }),
    keyboard: buildColorPanelKeyboard(color, product.id),
  };
}

async function buildVariantView(
  variantId: string,
  notice?: string
): Promise<RenderedView> {
  const summary = await getAdminVariantSummary(variantId);
  if (!summary) {
    throw new AppError('VARIANT_NOT_FOUND');
  }
  return {
    text: renderVariantStockText({
      productName: summary.productName,
      productVersion: summary.productVersion,
      colorName: summary.colorName,
      variant: summary.variant,
      notice,
    }),
    keyboard: buildVariantStockKeyboard({
      variant: summary.variant,
      colorId: summary.colorId,
    }),
  };
}

async function buildQuickStockView(
  productId: string,
  page = 1,
  notice?: string
): Promise<RenderedView> {
  const product = await getAdminProductDetail(productId);
  if (!product) {
    throw new AppError('PRODUCT_NOT_FOUND');
  }

  const allEntries: QuickStockEntry[] = [];
  for (const color of product.colors) {
    for (const variant of color.variants) {
      allEntries.push({ colorName: color.name, variant });
    }
  }

  if (allEntries.length === 0) {
    return buildProductView(
      productId,
      'ℹ️ Este producto aún no tiene tallas registradas para ajustar stock.'
    );
  }

  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(allEntries.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const slice = allEntries.slice((safePage - 1) * pageSize, safePage * pageSize);

  return {
    text: renderQuickStockText({
      product,
      page: safePage,
      totalPages,
      notice,
    }),
    keyboard: buildQuickStockMatrixKeyboard({
      productId: product.id,
      entries: slice,
      page: safePage,
      totalPages,
    }),
  };
}

async function openSearchOrQuickLauncher(params: {
  userId: number;
  chatId: number;
  session: BotSession;
  mode: 'view' | 'quick_stock';
  statusFilter?: ProductStatus;
}): Promise<FlowExecutionOutput> {
  await saveBotSession({
    userId: params.userId,
    chatId: params.chatId,
    expectedVersion: params.session.version,
    flow: 'search_products',
    step: 'ask_query',
    payload: {
      mode: params.mode,
      statusFilter: params.statusFilter ?? null,
    },
  });

  if (params.mode === 'quick_stock') {
    const recent = (await listAdminProducts('published')).slice(0, 6);
    if (recent.length > 0) {
      return {
        view: {
          text: '⚡ *Bajar stock rápido*\nEscribe el *nombre, SKU o categoría* del producto (o toca uno reciente):',
          keyboard: buildSearchResultsKeyboard({
            items: recent,
            mode: 'quick_stock',
          }),
        },
      };
    }
    return {
      view: {
        text: '⚡ *Bajar stock rápido*\n_Aún no hay productos publicados._',
        keyboard: buildCancelFlowKeyboard('m:menu'),
      },
    };
  }

  return {
    view: {
      text: '🔍 *Buscar producto*\nEscribe el *nombre, SKU o categoría* (máx. 80 caracteres):',
      keyboard: buildCancelFlowKeyboard('m:menu'),
    },
  };
}

async function resetSessionToMenu(params: {
  userId: number;
  chatId: number;
  session: BotSession;
}): Promise<BotSession> {
  if (params.session.flow === 'menu' && params.session.step === 'idle') {
    return params.session;
  }
  return saveBotSession({
    userId: params.userId,
    chatId: params.chatId,
    expectedVersion: params.session.version,
    flow: 'menu',
    step: 'idle',
    payload: {},
  });
}

export async function handleMenuView(params: {
  userId: number;
  chatId: number;
  session: BotSession;
  notice?: string;
}): Promise<FlowExecutionOutput> {
  await resetSessionToMenu(params);
  await Promise.all([retryPendingInvalidationIfDirty(), runSweepSafely()]);
  const menu = renderMainMenuView(params.notice);
  return {
    view: {
      text: menu.text,
      keyboard: buildMainMenuKeyboard(),
    },
  };
}

export async function handleCallbackAction(params: {
  userId: number;
  chatId: number;
  updateId: number;
  session: BotSession;
  data: string;
}): Promise<FlowExecutionOutput> {
  const parts = params.data.split(':');
  const scope = parts[0];
  const action = parts[1];

  if (scope === 'm' && action === 'menu') {
    return handleMenuView(params);
  }

  if (scope === 'm' && action === 'fast') {
    return openSearchOrQuickLauncher({
      userId: params.userId,
      chatId: params.chatId,
      session: params.session,
      mode: 'quick_stock',
      statusFilter: 'published',
    });
  }

  if (scope === 'm' && action === 'srch') {
    const filterKey = parts[2];
    const filterMap: Record<string, ProductStatus> = {
      pub: 'published',
      dft: 'draft',
      off: 'deactivated',
    };
    return openSearchOrQuickLauncher({
      userId: params.userId,
      chatId: params.chatId,
      session: params.session,
      mode: 'view',
      statusFilter: filterKey ? filterMap[filterKey] : undefined,
    });
  }

  if (scope === 'm' && action === 'new') {
    await saveBotSession({
      userId: params.userId,
      chatId: params.chatId,
      expectedVersion: params.session.version,
      flow: 'new_product',
      step: 'ask_name',
      payload: {},
    });
    return {
      view: {
        text: '➕ *Nuevo producto (1/5)*\nEscribe el *nombre* del producto (máx. 160 caracteres):',
        keyboard: buildCancelFlowKeyboard('m:menu'),
      },
    };
  }

  if (scope === 'm' && action === 'skip_desc') {
    if (params.session.flow !== 'new_product' || params.session.step !== 'ask_description') {
      return handleMenuView({ ...params, notice: 'ℹ️ Sesión reiniciada.' });
    }
    await saveBotSession({
      userId: params.userId,
      chatId: params.chatId,
      expectedVersion: params.session.version,
      flow: 'new_product',
      step: 'ask_sku',
      payload: { ...params.session.payload, description: null },
    });
    return {
      view: {
        text: '➕ *Nuevo producto (5/5)*\nEscribe el *SKU* público (opcional) o pulsa *Omitir*:',
        keyboard: buildSkipOptionalKeyboard('m:skip_sku', 'm:menu'),
      },
    };
  }

  if (scope === 'm' && action === 'skip_sku') {
    if (params.session.flow !== 'new_product' || params.session.step !== 'ask_sku') {
      return handleMenuView({ ...params, notice: 'ℹ️ Sesión reiniciada.' });
    }
    const p = params.session.payload;
    const created = await createProductDraft({
      userId: params.userId,
      updateId: params.updateId,
      name: String(p.name),
      priceCents: Number(p.priceCents),
      category: String(p.category),
      description: (p.description as string | null) ?? null,
      sku: null,
    });
    await saveBotSession({
      userId: params.userId,
      chatId: params.chatId,
      expectedVersion: params.session.version,
      flow: 'menu',
      step: 'idle',
      payload: {},
    });
    return {
      view: await buildProductView(
        created.product_id,
        '✅ Borrador creado. Añade colores, fotos y tallas para publicarlo.'
      ),
    };
  }

  if (scope === 'm' && action === 'list') {
    await resetSessionToMenu(params);
    const filterKey = (parts[2] ?? 'pub') as 'pub' | 'dft' | 'off';
    const page = Math.max(1, Number.parseInt(parts[3] ?? '1', 10) || 1);
    const statusMap: Record<'pub' | 'dft' | 'off', ProductStatus> = {
      pub: 'published',
      dft: 'draft',
      off: 'deactivated',
    };
    const titleMap: Record<'pub' | 'dft' | 'off', string> = {
      pub: '📦 *Productos publicados*',
      dft: '📝 *Borradores*',
      off: '⏸️ *Productos desactivados*',
    };
    const all = await listAdminProducts(statusMap[filterKey]);
    const pageSize = 8;
    const totalPages = Math.max(1, Math.ceil(all.length / pageSize));
    const safePage = Math.min(page, totalPages);
    const slice = all.slice((safePage - 1) * pageSize, safePage * pageSize);

    return {
      view: {
        text:
          slice.length === 0
            ? `${titleMap[filterKey]}\n\n_No hay productos en este estado._`
            : `${titleMap[filterKey]} (${all.length} total, pág. ${safePage}/${totalPages})`,
        keyboard: buildProductListKeyboard({
          items: slice,
          filterKey,
          page: safePage,
          totalPages,
        }),
      },
    };
  }

  if (scope === 'p' && action === 'view') {
    await resetSessionToMenu(params);
    const productId = parts[2] ?? '';
    return { view: await buildProductView(productId) };
  }

  if (scope === 'p' && action === 'qstk') {
    await resetSessionToMenu(params);
    const productId = parts[2] ?? '';
    const page = Math.max(1, Number.parseInt(parts[3] ?? '1', 10) || 1);
    return { view: await buildQuickStockView(productId, page) };
  }

  if (scope === 'p' && action === 'edit') {
    await resetSessionToMenu(params);
    const productId = parts[2] ?? '';
    const product = await getAdminProductDetail(productId);
    if (!product) throw new AppError('PRODUCT_NOT_FOUND');
    return {
      view: {
        text: `✏️ *Editar ficha: ${escapeMarkdown(product.name)}* (v${product.version})\nElige el campo que deseas actualizar:`,
        keyboard: buildEditProductKeyboard(product),
      },
    };
  }

  if (scope === 'p' && action === 'ef') {
    const field = parts[2] ?? '';
    const productId = parts[3] ?? '';
    const version = Number.parseInt(parts[4] ?? '0', 10);
    await saveBotSession({
      userId: params.userId,
      chatId: params.chatId,
      expectedVersion: params.session.version,
      flow: 'edit_field',
      step: 'ask_value',
      payload: { field, productId, version },
    });
    const labels: Record<string, string> = {
      name: 'el nuevo *nombre*',
      prc: 'el nuevo *precio en USD* (ej. `29.90`)',
      cat: 'la nueva *categoría*',
      dsc: 'la nueva *descripción* (o `-` para vaciarla)',
      sku: 'el nuevo *SKU* (o `-` para quitarlo)',
    };
    return {
      view: {
        text: `✏️ Envía ${labels[field] ?? 'el nuevo valor'}:`,
        keyboard: buildCancelFlowKeyboard(`p:view:${productId}`),
      },
    };
  }

  if (scope === 'p' && action === 'pub') {
    const productId = parts[2] ?? '';
    const version = Number.parseInt(parts[3] ?? '0', 10);
    await publishProduct({
      userId: params.userId,
      updateId: params.updateId,
      productId,
      expectedVersion: version,
    });
    const cacheNotice = await invalidateAfterMutation();
    return {
      view: await buildProductView(
        productId,
        cacheNotice ?? '✅ Producto publicado y catálogo actualizado.'
      ),
      callbackAlert: 'Producto publicado',
    };
  }

  if (scope === 'p' && action === 'off') {
    const productId = parts[2] ?? '';
    const version = Number.parseInt(parts[3] ?? '0', 10);
    await deactivateProduct({
      userId: params.userId,
      updateId: params.updateId,
      productId,
      expectedVersion: version,
    });
    const cacheNotice = await invalidateAfterMutation();
    return {
      view: await buildProductView(
        productId,
        cacheNotice ?? '⏸️ Producto desactivado del catálogo público.'
      ),
      callbackAlert: 'Producto desactivado',
    };
  }

  if (scope === 'p' && action === 'dask') {
    const productId = parts[2] ?? '';
    const version = Number.parseInt(parts[3] ?? '0', 10);
    const product = await getAdminProductDetail(productId);
    if (!product) throw new AppError('PRODUCT_NOT_FOUND');

    const confAction = product.status === 'draft' ? 'discard_draft' : 'delete_product';
    const conf = await createConfirmationToken({
      userId: params.userId,
      updateId: params.updateId,
      action: confAction,
      entityId: productId,
      expectedVersion: version,
    });

    const actionLabel = confAction === 'discard_draft' ? 'descartar borrador' : 'eliminar definitivamente';
    const warning =
      confAction === 'discard_draft'
        ? `⚠️ ¿Descartar el borrador *${escapeMarkdown(product.name)}*? Esta acción no se puede deshacer.`
        : `⚠️ ¿Eliminar permanentemente *${escapeMarkdown(product.name)}*? No quedará como borrador ni podrá restaurarse.`;

    return {
      view: {
        text: warning,
        keyboard: buildDestructiveConfirmKeyboard({
          token: conf.token,
          productId,
          actionLabel,
        }),
      },
    };
  }

  if (scope === 'p' && action === 'dcfm') {
    const token = parts[2] ?? '';
    const db = getServiceDb();
    const { data: confRow } = await db
      .from('admin_confirmations')
      .select('action, entity_id')
      .eq('token', token)
      .maybeSingle();

    if (!confRow) {
      throw new AppError('CONFIRMATION_INVALID');
    }

    const productId = confRow.entity_id as string;
    const confAction = confRow.action as 'discard_draft' | 'delete_product';

    if (confAction === 'discard_draft') {
      await discardDraftProduct({
        userId: params.userId,
        updateId: params.updateId,
        productId,
        token,
      });
      await runSweepSafely();
      return handleMenuView({
        ...params,
        notice: '🗑️ Borrador descartado permanentemente.',
      });
    }

    await deleteProductPermanently({
      userId: params.userId,
      updateId: params.updateId,
      productId,
      token,
    });
    const cacheNotice = await invalidateAfterMutation();
    await runSweepSafely();
    return handleMenuView({
      ...params,
      notice: cacheNotice ?? '🗑️ Producto eliminado permanentemente.',
    });
  }

  if (scope === 'c' && action === 'add') {
    const productId = parts[2] ?? '';
    const product = await getAdminProductDetail(productId);
    if (!product) throw new AppError('PRODUCT_NOT_FOUND');

    if (product.colors.length >= LIMITS.MAX_COLORS_PER_PRODUCT) {
      throw new AppError('COLOR_LIMIT_REACHED');
    }

    const flow = product.status === 'published' ? 'add_published_color' : 'add_draft_color';
    await saveBotSession({
      userId: params.userId,
      chatId: params.chatId,
      expectedVersion: params.session.version,
      flow,
      step: 'ask_color_name',
      payload: { productId, productVersion: product.version },
    });

    const hint =
      product.status === 'published'
        ? '\n_(Como está publicado, luego pediremos talla inicial, stock y foto antes de guardarlo)_'
        : '';

    return {
      view: {
        text: `🎨 Escribe el *nombre del color* (ej. Rojo, Negro):${hint}`,
        keyboard: buildCancelFlowKeyboard(`p:view:${productId}`),
      },
    };
  }

  if (scope === 'c' && action === 'view') {
    await resetSessionToMenu(params);
    const colorId = parts[2] ?? '';
    return { view: await buildColorView(colorId) };
  }

  if (scope === 'c' && action === 'img') {
    const colorId = parts[2] ?? '';
    const db = getServiceDb();
    const { data: colorRow } = await db
      .from('product_colors')
      .select('id, product_id, products!inner(version)')
      .eq('id', colorId)
      .maybeSingle();

    if (!colorRow) throw new AppError('COLOR_NOT_FOUND');
    const productVersion = (colorRow.products as unknown as { version: number }).version;
    const productId = colorRow.product_id as string;

    await saveBotSession({
      userId: params.userId,
      chatId: params.chatId,
      expectedVersion: params.session.version,
      flow: 'upload_image',
      step: 'ask_photo',
      payload: { colorId, productId, productVersion },
    });

    return {
      view: {
        text: '🖼️ Envía la *foto* para este color (JPEG, PNG o WebP, máx. 5 MB y 8000 px):',
        keyboard: buildCancelFlowKeyboard(`c:view:${colorId}`),
      },
    };
  }

  if (scope === 'c' && action === 'sadd') {
    const colorId = parts[2] ?? '';
    const db = getServiceDb();
    const { data: colorRow } = await db
      .from('product_colors')
      .select('id, product_id, products!inner(version)')
      .eq('id', colorId)
      .maybeSingle();

    if (!colorRow) throw new AppError('COLOR_NOT_FOUND');
    const productVersion = (colorRow.products as unknown as { version: number }).version;

    await saveBotSession({
      userId: params.userId,
      chatId: params.chatId,
      expectedVersion: params.session.version,
      flow: 'add_size',
      step: 'ask_size_name',
      payload: { colorId, productVersion },
    });

    return {
      view: {
        text: '📏 Escribe la *talla* que deseas añadir (ej. `S`, `M`, `L`, `38`):',
        keyboard: buildCancelFlowKeyboard(`c:view:${colorId}`),
      },
    };
  }

  if (scope === 'v' && action === 'view') {
    await resetSessionToMenu(params);
    const variantId = parts[2] ?? '';
    return { view: await buildVariantView(variantId) };
  }

  if (scope === 'v' && action === 'adj') {
    const variantId = parts[2] ?? '';
    const delta = Number.parseInt(parts[3] ?? '0', 10);
    // CUJ 3 & ADR-001 Amendment: relative deltas pass expectedStockVersion = null
    await adjustVariantStock({
      userId: params.userId,
      updateId: params.updateId,
      variantId,
      delta,
      expectedStockVersion: null,
    });
    const cacheNotice = await invalidateAfterMutation();
    return {
      view: await buildVariantView(variantId, cacheNotice ?? '✅ Stock actualizado.'),
    };
  }

  if (scope === 'v' && action === 'set') {
    const variantId = parts[2] ?? '';
    const expectedStockVersion = Number.parseInt(parts[3] ?? '0', 10);
    const summary = await getAdminVariantSummary(variantId);
    if (!summary) throw new AppError('VARIANT_NOT_FOUND');

    if (summary.variant.stockVersion !== expectedStockVersion) {
      return {
        view: await buildVariantView(
          variantId,
          '⚠️ El panel estaba desactualizado. Se recargó el stock actual.'
        ),
      };
    }

    await saveBotSession({
      userId: params.userId,
      chatId: params.chatId,
      expectedVersion: params.session.version,
      flow: 'set_stock',
      step: 'ask_qty',
      payload: {
        variantId,
        stockVersion: expectedStockVersion,
        currentStock: summary.variant.stock,
      },
    });

    return {
      view: {
        text: `✏️ *Fijar cantidad* para talla *${escapeMarkdown(summary.variant.size)}*\nStock actual: *${summary.variant.stock}*\nEscribe la cantidad exacta (entero ≥ 0):`,
        keyboard: buildCancelFlowKeyboard(`v:view:${variantId}`),
      },
    };
  }

  if (scope === 'q' && action === 'adj') {
    const variantId = parts[2] ?? '';
    const delta = Number.parseInt(parts[3] ?? '0', 10);
    const page = Math.max(1, Number.parseInt(parts[4] ?? '1', 10) || 1);
    const result = await adjustVariantStock({
      userId: params.userId,
      updateId: params.updateId,
      variantId,
      delta,
      expectedStockVersion: null,
    });
    const cacheNotice = await invalidateAfterMutation();
    const summary = await getAdminVariantSummary(variantId);
    if (!summary) throw new AppError('VARIANT_NOT_FOUND');
    const sign = delta > 0 ? `+${delta}` : `${delta}`;
    const notice =
      cacheNotice ??
      `✅ ${summary.colorName} · ${summary.variant.size}: ${sign} → *${result.stock} u.*`;
    return {
      view: await buildQuickStockView(summary.productId, page, notice),
    };
  }

  if (scope === 'q' && action === 'set') {
    const variantId = parts[2] ?? '';
    const expectedStockVersion = Number.parseInt(parts[3] ?? '0', 10);
    const page = Math.max(1, Number.parseInt(parts[4] ?? '1', 10) || 1);
    const summary = await getAdminVariantSummary(variantId);
    if (!summary) throw new AppError('VARIANT_NOT_FOUND');

    if (summary.variant.stockVersion !== expectedStockVersion) {
      return {
        view: await buildQuickStockView(
          summary.productId,
          page,
          '⚠️ El panel estaba desactualizado. Se recargó el stock actual.'
        ),
      };
    }

    await saveBotSession({
      userId: params.userId,
      chatId: params.chatId,
      expectedVersion: params.session.version,
      flow: 'set_stock',
      step: 'ask_qty',
      payload: {
        variantId,
        stockVersion: expectedStockVersion,
        currentStock: summary.variant.stock,
        returnTo: { mode: 'qstk', productId: summary.productId, page },
      },
    });

    return {
      view: {
        text: `✏️ *Fijar cantidad* — ${escapeMarkdown(summary.colorName)} · *${escapeMarkdown(summary.variant.size)}*\nStock actual: *${summary.variant.stock}*\nEscribe la cantidad exacta (entero ≥ 0):`,
        keyboard: buildCancelFlowKeyboard(`p:qstk:${summary.productId}:${page}`),
      },
    };
  }

  return handleMenuView(params);
}

export async function handleMessageAction(params: {
  api: Api;
  userId: number;
  chatId: number;
  updateId: number;
  session: BotSession;
  message: Message;
}): Promise<FlowExecutionOutput> {
  const text = params.message.text?.trim() ?? '';

  if (text === '/start' || text === '/menu') {
    return handleMenuView(params);
  }

  if (text === '/buscar') {
    return openSearchOrQuickLauncher({
      userId: params.userId,
      chatId: params.chatId,
      session: params.session,
      mode: 'view',
    });
  }

  if (text.startsWith('/buscar ')) {
    await resetSessionToMenu(params);
    const query = text.slice('/buscar '.length).trim();
    const results = await listAdminProducts(undefined, query);
    return {
      view: {
        text:
          results.length === 0
            ? `🔍 Sin resultados para *${escapeMarkdown(query)}*.`
            : `🔍 Resultados para *${escapeMarkdown(query)}* (${results.length}):`,
        keyboard: buildSearchResultsKeyboard({
          items: results.slice(0, 10),
          mode: 'view',
        }),
      },
    };
  }

  if (params.session.expired) {
    return handleMenuView({
      ...params,
      notice: '⏱️ Tu sesión anterior expiró (5 min). Volvimos al menú principal.',
    });
  }

  const { flow, step, payload } = params.session;

  // 0. Search products (Option 2 & 3A)
  if (flow === 'search_products' && step === 'ask_query') {
    const mode = payload.mode === 'quick_stock' ? 'quick_stock' : 'view';
    const statusFilter =
      typeof payload.statusFilter === 'string'
        ? (payload.statusFilter as ProductStatus)
        : undefined;
    const results = await listAdminProducts(statusFilter, text);

    await saveBotSession({
      userId: params.userId,
      chatId: params.chatId,
      expectedVersion: params.session.version,
      flow,
      step,
      payload,
    });

    if (results.length === 0) {
      return {
        view: {
          text: `🔍 No encontré productos para *${escapeMarkdown(text)}*.\nEscribe otro término o vuelve al menú:`,
          keyboard: buildCancelFlowKeyboard('m:menu'),
        },
      };
    }

    const header =
      mode === 'quick_stock'
        ? `⚡ *Stock rápido — elige producto* (${results.length} encontrados):`
        : `🔍 *Resultados para "${escapeMarkdown(text)}"* (${results.length}):`;

    return {
      view: {
        text: header,
        keyboard: buildSearchResultsKeyboard({
          items: results.slice(0, 10),
          mode,
        }),
      },
    };
  }

  // 1. New product wizard
  if (flow === 'new_product') {
    if (step === 'ask_name') {
      if (text.length < 1 || text.length > 160) {
        throw new AppError('PRODUCT_NAME_INVALID');
      }
      await saveBotSession({
        userId: params.userId,
        chatId: params.chatId,
        expectedVersion: params.session.version,
        flow,
        step: 'ask_price',
        payload: { ...payload, name: text },
      });
      return {
        view: {
          text: '➕ *Nuevo producto (2/5)*\nEscribe el *precio común en USD* (ej. `24.90`):',
          keyboard: buildCancelFlowKeyboard('m:menu'),
        },
      };
    }

    if (step === 'ask_price') {
      const priceCents = parsePriceToCents(text);
      await saveBotSession({
        userId: params.userId,
        chatId: params.chatId,
        expectedVersion: params.session.version,
        flow,
        step: 'ask_category',
        payload: { ...payload, priceCents },
      });
      return {
        view: {
          text: '➕ *Nuevo producto (3/5)*\nEscribe la *categoría* (ej. `Camisas`, `Vestidos`):',
          keyboard: buildCancelFlowKeyboard('m:menu'),
        },
      };
    }

    if (step === 'ask_category') {
      const category = text.replace(/\s+/g, ' ').trim();
      if (category.length < 1 || category.length > 80) {
        throw new AppError('PRODUCT_CATEGORY_INVALID');
      }
      await saveBotSession({
        userId: params.userId,
        chatId: params.chatId,
        expectedVersion: params.session.version,
        flow,
        step: 'ask_description',
        payload: { ...payload, category },
      });
      return {
        view: {
          text: '➕ *Nuevo producto (4/5)*\nEscribe una *descripción* (opcional) o pulsa *Omitir*:',
          keyboard: buildSkipOptionalKeyboard('m:skip_desc', 'm:menu'),
        },
      };
    }

    if (step === 'ask_description') {
      if (text.length > 2000) {
        throw new AppError('PRODUCT_DESCRIPTION_INVALID');
      }
      await saveBotSession({
        userId: params.userId,
        chatId: params.chatId,
        expectedVersion: params.session.version,
        flow,
        step: 'ask_sku',
        payload: { ...payload, description: text || null },
      });
      return {
        view: {
          text: '➕ *Nuevo producto (5/5)*\nEscribe el *SKU* público (opcional) o pulsa *Omitir*:',
          keyboard: buildSkipOptionalKeyboard('m:skip_sku', 'm:menu'),
        },
      };
    }

    if (step === 'ask_sku') {
      if (text.length > 64) {
        throw new AppError('PRODUCT_SKU_INVALID');
      }
      const created = await createProductDraft({
        userId: params.userId,
        updateId: params.updateId,
        name: String(payload.name),
        priceCents: Number(payload.priceCents),
        category: String(payload.category),
        description: (payload.description as string | null) ?? null,
        sku: text || null,
      });
      await resetSessionToMenu(params);
      return {
        view: await buildProductView(
          created.product_id,
          '✅ Borrador creado. Añade colores, fotos y tallas para publicarlo.'
        ),
      };
    }
  }

  // 2. Edit field
  if (flow === 'edit_field' && step === 'ask_value') {
    const field = String(payload.field);
    const productId = String(payload.productId);
    const expectedVersion = Number(payload.version);

    await updateProductFields({
      userId: params.userId,
      updateId: params.updateId,
      productId,
      expectedVersion,
      name: field === 'name' ? text : null,
      priceCents: field === 'prc' ? parsePriceToCents(text) : null,
      category: field === 'cat' ? text : null,
      description: field === 'dsc' && text !== '-' ? text : null,
      clearDescription: field === 'dsc' && text === '-',
      sku: field === 'sku' && text !== '-' ? text : null,
      clearSku: field === 'sku' && text === '-',
    });

    await resetSessionToMenu(params);
    const cacheNotice = await invalidateAfterMutation();
    return {
      view: await buildProductView(productId, cacheNotice ?? '✅ Ficha actualizada.'),
    };
  }

  // 3. Add color to draft/deactivated product
  if (flow === 'add_draft_color' && step === 'ask_color_name') {
    const productId = String(payload.productId);
    const expectedVersion = Number(payload.productVersion);
    const res = await addDraftColor({
      userId: params.userId,
      updateId: params.updateId,
      productId,
      expectedVersion,
      colorName: text,
    });
    await resetSessionToMenu(params);
    return {
      view: await buildColorView(
        res.color_id,
        '✅ Color añadido. Ahora sube su foto y registra al menos una talla.'
      ),
    };
  }

  // 4. Add complete color to published product
  if (flow === 'add_published_color') {
    const productId = String(payload.productId);
    const expectedVersion = Number(payload.productVersion);

    if (step === 'ask_color_name') {
      const colorName = text.replace(/\s+/g, ' ').trim();
      if (colorName.length < 1 || colorName.length > 60) {
        throw new AppError('COLOR_NAME_INVALID');
      }
      await saveBotSession({
        userId: params.userId,
        chatId: params.chatId,
        expectedVersion: params.session.version,
        flow,
        step: 'ask_size',
        payload: { ...payload, colorName },
      });
      return {
        view: {
          text: '📏 Escribe la *talla inicial* para este color (ej. `M`):',
          keyboard: buildCancelFlowKeyboard(`p:view:${productId}`),
        },
      };
    }

    if (step === 'ask_size') {
      const size = text.replace(/\s+/g, ' ').trim();
      if (size.length < 1 || size.length > 32) {
        throw new AppError('SIZE_NAME_INVALID');
      }
      await saveBotSession({
        userId: params.userId,
        chatId: params.chatId,
        expectedVersion: params.session.version,
        flow,
        step: 'ask_stock',
        payload: { ...payload, size },
      });
      return {
        view: {
          text: '📦 Escribe el *stock inicial* (entero ≥ 0):',
          keyboard: buildCancelFlowKeyboard(`p:view:${productId}`),
        },
      };
    }

    if (step === 'ask_stock') {
      const initialStock = parseNonNegativeInt(text);
      await saveBotSession({
        userId: params.userId,
        chatId: params.chatId,
        expectedVersion: params.session.version,
        flow,
        step: 'ask_photo',
        payload: { ...payload, initialStock },
      });
      return {
        view: {
          text: '🖼️ Por último, envía la *foto* del nuevo color (JPEG, PNG o WebP, máx. 5 MB):',
          keyboard: buildCancelFlowKeyboard(`p:view:${productId}`),
        },
      };
    }

    if (step === 'ask_photo') {
      const fileRef = extractTelegramImageFile(params.message);
      const uploaded = await downloadValidateAndUploadTelegramImage({
        api: params.api,
        fileId: fileRef.fileId,
        reportedFileSize: fileRef.fileSize,
        productId,
        colorKey: `new-${params.updateId}`,
      });

      const res = await addPublishedColor({
        userId: params.userId,
        updateId: params.updateId,
        productId,
        expectedVersion,
        colorName: String(payload.colorName),
        storagePath: uploaded.storagePath,
        mimeType: uploaded.mimeType,
        width: uploaded.width,
        height: uploaded.height,
        bytes: uploaded.bytes,
        size: String(payload.size),
        initialStock: Number(payload.initialStock),
      });

      await resetSessionToMenu(params);
      const cacheNotice = await invalidateAfterMutation();
      return {
        view: await buildColorView(
          res.color_id,
          cacheNotice ?? '✅ Color añadido al producto publicado.'
        ),
      };
    }
  }

  // 5. Add size to existing color
  if (flow === 'add_size') {
    const colorId = String(payload.colorId);
    const productVersion = Number(payload.productVersion);

    if (step === 'ask_size_name') {
      const size = text.replace(/\s+/g, ' ').trim();
      if (size.length < 1 || size.length > 32) {
        throw new AppError('SIZE_NAME_INVALID');
      }
      await saveBotSession({
        userId: params.userId,
        chatId: params.chatId,
        expectedVersion: params.session.version,
        flow,
        step: 'ask_size_stock',
        payload: { ...payload, size },
      });
      return {
        view: {
          text: `📦 Escribe el *stock inicial* para la talla *${escapeMarkdown(size)}* (entero ≥ 0):`,
          keyboard: buildCancelFlowKeyboard(`c:view:${colorId}`),
        },
      };
    }

    if (step === 'ask_size_stock') {
      const initialStock = parseNonNegativeInt(text);
      await addColorVariant({
        userId: params.userId,
        updateId: params.updateId,
        colorId,
        expectedProductVersion: productVersion,
        size: String(payload.size),
        initialStock,
      });
      await resetSessionToMenu(params);
      const cacheNotice = await invalidateAfterMutation();
      return {
        view: await buildColorView(
          colorId,
          cacheNotice ?? '✅ Talla añadida correctamente.'
        ),
      };
    }
  }

  // 6. Upload / replace image for a color (CUJ 4)
  if (flow === 'upload_image' && step === 'ask_photo') {
    const colorId = String(payload.colorId);
    const productId = String(payload.productId);
    const productVersion = Number(payload.productVersion);

    const fileRef = extractTelegramImageFile(params.message);
    const uploaded = await downloadValidateAndUploadTelegramImage({
      api: params.api,
      fileId: fileRef.fileId,
      reportedFileSize: fileRef.fileSize,
      productId,
      colorKey: colorId,
    });

    const result = await setColorImage({
      userId: params.userId,
      updateId: params.updateId,
      colorId,
      expectedProductVersion: productVersion,
      storagePath: uploaded.storagePath,
      mimeType: uploaded.mimeType,
      width: uploaded.width,
      height: uploaded.height,
      bytes: uploaded.bytes,
    });

    await resetSessionToMenu(params);
    const cacheNotice = await invalidateAfterMutation();
    if (result.replaced_image_id) {
      await runSweepSafely();
    }

    const msg = result.replaced_image_id
      ? '✅ Foto reemplazada. La anterior se purgará tras 24 horas.'
      : '✅ Foto guardada.';
    return {
      view: await buildColorView(colorId, cacheNotice ?? msg),
    };
  }

  // 7. Set absolute stock quantity ("Fijar cantidad", CUJ 3)
  if (flow === 'set_stock' && step === 'ask_qty') {
    const variantId = String(payload.variantId);
    const expectedStockVersion = Number(payload.stockVersion);
    const currentStock = Number(payload.currentStock);
    const returnTo = payload.returnTo as
      | { mode?: string; productId?: string; page?: number }
      | undefined;
    const targetQty = parseNonNegativeInt(text);

    const renderReturnView = async (notice: string) => {
      if (returnTo?.mode === 'qstk' && returnTo.productId) {
        return buildQuickStockView(returnTo.productId, returnTo.page ?? 1, notice);
      }
      return buildVariantView(variantId, notice);
    };

    if (targetQty === currentStock) {
      await resetSessionToMenu(params);
      return {
        view: await renderReturnView('ℹ️ El stock ya tenía esa cantidad.'),
      };
    }

    const delta = targetQty - currentStock;
    try {
      await adjustVariantStock({
        userId: params.userId,
        updateId: params.updateId,
        variantId,
        delta,
        expectedStockVersion,
      });
    } catch (err) {
      if (err instanceof AppError && err.code === 'STOCK_STALE') {
        await resetSessionToMenu(params);
        return {
          view: await renderReturnView(
            '⚠️ El stock cambió antes de confirmar. Revisa la cantidad actual y vuelve a fijar si lo necesitas.'
          ),
        };
      }
      throw err;
    }

    await resetSessionToMenu(params);
    const cacheNotice = await invalidateAfterMutation();
    return {
      view: await renderReturnView(cacheNotice ?? '✅ Stock fijado.'),
    };
  }

  return handleMenuView(params);
}

function extractTelegramImageFile(message: Message): {
  fileId: string;
  fileSize?: number;
} {
  if (message.photo && message.photo.length > 0) {
    const largest = message.photo[message.photo.length - 1]!;
    return { fileId: largest.file_id, fileSize: largest.file_size };
  }
  if (message.document) {
    const mime = message.document.mime_type ?? '';
    if (mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp') {
      return {
        fileId: message.document.file_id,
        fileSize: message.document.file_size,
      };
    }
    throw new AppError('IMAGE_UNSUPPORTED_TYPE');
  }
  throw new AppError(
    'IMAGE_UNSUPPORTED_TYPE',
    'Por favor envía una foto (JPEG, PNG o WebP, máx. 5 MB).'
  );
}
