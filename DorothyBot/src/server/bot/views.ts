import type { Api, InlineKeyboard } from 'grammy';
import {
  formatPriceUsd,
  formatStatusLabelEs,
  type AdminColor,
  type AdminProductDetail,
  type AdminVariant,
} from '../catalog/types';

export interface RenderedView {
  text: string;
  keyboard?: InlineKeyboard;
  notice?: string;
}

export function renderMainMenuView(notice?: string): RenderedView {
  const lines = [
    '🛍️ *Panel de Administración — Catálogo*',
    'Selecciona una opción para gestionar productos, variantes y stock.',
  ];
  if (notice) lines.push('', notice);
  return { text: lines.join('\n') };
}

export function renderProductDetailText(product: AdminProductDetail, notice?: string): string {
  const lines = [
    `📦 *${escapeMarkdown(product.name)}*`,
    `Estado: *${formatStatusLabelEs(product.status)}* · v${product.version}`,
    `Precio: *${formatPriceUsd(product.priceCents)}*`,
    `Categoría: ${escapeMarkdown(product.category)}`,
    `SKU: ${product.sku ? escapeMarkdown(product.sku) : '_Sin SKU_'}`,
  ];

  if (product.description) {
    lines.push(`Descripción: ${escapeMarkdown(product.description)}`);
  }

  lines.push('');
  if (product.colors.length === 0) {
    lines.push('🎨 _Aún no tiene colores registrados._');
  } else {
    lines.push(`🎨 *Colores (${product.colors.length}/5):*`);
    for (const c of product.colors) {
      const photoStatus = c.activeImage ? '✅ Foto' : '❌ Sin foto';
      const sizesSummary =
        c.variants.length > 0
          ? c.variants.map((v) => `${escapeMarkdown(v.size)}: ${v.stock}`).join(', ')
          : 'Sin tallas';
      lines.push(`• *${escapeMarkdown(c.name)}* (${photoStatus}) — ${sizesSummary}`);
    }
  }

  if (notice) {
    lines.push('', notice);
  }
  return lines.join('\n');
}

export function renderColorDetailText(params: {
  productName: string;
  productStatus: AdminProductDetail['status'];
  color: AdminColor;
  notice?: string;
}): string {
  const { color } = params;
  const lines = [
    `🎨 *Color: ${escapeMarkdown(color.name)}*`,
    `Producto: ${escapeMarkdown(params.productName)} (${formatStatusLabelEs(params.productStatus)})`,
    color.activeImage
      ? `Foto activa: ✅ ${color.activeImage.width}×${color.activeImage.height} (${Math.round(color.activeImage.bytes / 1024)} KB)`
      : 'Foto activa: ❌ Pendiente',
    '',
    color.variants.length > 0
      ? `📏 *Tallas (${color.variants.length}/6):* selecciona una para ajustar stock.`
      : '📏 _Aún no hay tallas registradas para este color._',
  ];

  if (params.notice) {
    lines.push('', params.notice);
  }
  return lines.join('\n');
}

export function renderVariantStockText(params: {
  productName: string;
  productVersion: number;
  colorName: string;
  variant: AdminVariant;
  notice?: string;
}): string {
  const { variant } = params;
  const lines = [
    `📦 *Ajuste de stock*`,
    `Producto: ${escapeMarkdown(params.productName)} (v${params.productVersion})`,
    `Color: *${escapeMarkdown(params.colorName)}* · Talla: *${escapeMarkdown(variant.size)}*`,
    `Stock actual: *${variant.stock}* unidades (ver. ${variant.stockVersion})`,
    '',
    'Usa ±1 / ±5 para sumar o restar, o *Fijar cantidad* para establecer un valor exacto.',
  ];
  if (params.notice) {
    lines.push('', params.notice);
  }
  return lines.join('\n');
}

export function renderQuickStockText(params: {
  product: AdminProductDetail;
  page: number;
  totalPages: number;
  notice?: string;
}): string {
  const { product } = params;
  const lines = [
    `⚡ *Stock rápido — ${escapeMarkdown(product.name)}*`,
    `Estado: *${formatStatusLabelEs(product.status)}* · v${product.version}${params.totalPages > 1 ? ` · Pág. ${params.page}/${params.totalPages}` : ''}`,
    'Toca `-5`, `-1`, `+1` o `✏️` debajo de cada talla para actualizar al instante.',
  ];

  if (params.notice) {
    lines.push('', params.notice);
  }
  return lines.join('\n');
}

export function escapeMarkdown(input: string): string {
  return input.replace(/([_*`\[])/g, '\\$1');
}

/**
 * Edits the existing inline message whenever possible (CUJ 3 requirement),
 * falling back to sending a new message when triggered by text/photo updates.
 */
export async function deliverBotView(params: {
  api: Api;
  chatId: number;
  messageId?: number;
  preferEdit: boolean;
  view: RenderedView;
}): Promise<{ messageId: number | null }> {
  const extra = {
    parse_mode: 'Markdown' as const,
    reply_markup: params.view.keyboard,
  };

  if (params.preferEdit && params.messageId) {
    try {
      const edited = await params.api.editMessageText(
        params.chatId,
        params.messageId,
        params.view.text,
        extra
      );
      if (typeof edited === 'object' && edited !== null && 'message_id' in edited) {
        return { messageId: edited.message_id };
      }
      return { messageId: params.messageId };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('message is not modified')) {
        return { messageId: params.messageId };
      }
      // Fall through to sendMessage if the original message cannot be edited
    }
  }

  const sent = await params.api.sendMessage(params.chatId, params.view.text, extra);
  return { messageId: sent.message_id };
}
