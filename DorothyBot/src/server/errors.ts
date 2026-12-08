export type AppErrorCode =
  | 'ADMIN_UNAUTHORIZED'
  | 'STOCK_INVALID'
  | 'STOCK_STALE'
  | 'VARIANT_NOT_FOUND'
  | 'STOCK_NEGATIVE'
  | 'PRODUCT_NOT_FOUND'
  | 'PRODUCT_STALE'
  | 'PRODUCT_INVALID_STATE'
  | 'PRODUCT_LIMIT_REACHED'
  | 'PRODUCT_NAME_INVALID'
  | 'PRODUCT_CATEGORY_INVALID'
  | 'PRODUCT_PRICE_INVALID'
  | 'PRODUCT_DESCRIPTION_INVALID'
  | 'PRODUCT_SKU_INVALID'
  | 'SKU_DUPLICATE'
  | 'COLOR_NOT_FOUND'
  | 'COLOR_NAME_INVALID'
  | 'COLOR_DUPLICATE'
  | 'COLOR_LIMIT_REACHED'
  | 'PUBLISHED_COLOR_REQUIRES_IMAGE_AND_SIZE'
  | 'SIZE_NAME_INVALID'
  | 'SIZE_DUPLICATE'
  | 'SIZE_LIMIT_REACHED'
  | 'PUBLISH_NO_COLORS'
  | 'PUBLISH_MISSING_IMAGE'
  | 'PUBLISH_MISSING_SIZE'
  | 'CONFIRMATION_INVALID'
  | 'PRODUCT_MUST_BE_DEACTIVATED'
  | 'SESSION_STALE'
  | 'UPDATE_NOT_CLAIMED'
  | 'IMAGE_TOO_LARGE'
  | 'IMAGE_UNSUPPORTED_TYPE'
  | 'IMAGE_DIMENSIONS_INVALID'
  | 'IMAGE_DOWNLOAD_FAILED'
  | 'IMAGE_UPLOAD_FAILED'
  | 'UNKNOWN_ERROR';

const ERROR_MESSAGES_ES: Record<AppErrorCode, string> = {
  ADMIN_UNAUTHORIZED: 'Acceso denegado. Tu usuario no está autorizado como administrador.',
  STOCK_INVALID: 'El ajuste de stock debe ser distinto de cero.',
  STOCK_STALE: 'Este panel quedó desactualizado por otro cambio. Se recargó la vista actual.',
  VARIANT_NOT_FOUND: 'La variante ya no existe.',
  STOCK_NEGATIVE: 'No hay existencias suficientes: el stock no puede quedar negativo.',
  PRODUCT_NOT_FOUND: 'El producto ya no existe.',
  PRODUCT_STALE: 'El producto cambió desde que abriste este panel. Vuelve a abrirlo para ver la versión actual.',
  PRODUCT_INVALID_STATE: 'Esta acción no es válida para el estado actual del producto.',
  PRODUCT_LIMIT_REACHED: 'Se alcanzó el límite máximo de 100 productos en Fase 1.',
  PRODUCT_NAME_INVALID: 'El nombre debe tener entre 1 y 160 caracteres.',
  PRODUCT_CATEGORY_INVALID: 'La categoría debe tener entre 1 y 80 caracteres.',
  PRODUCT_PRICE_INVALID: 'El precio debe ser mayor a USD 0.00.',
  PRODUCT_DESCRIPTION_INVALID: 'La descripción no puede superar los 2000 caracteres.',
  PRODUCT_SKU_INVALID: 'El SKU debe tener entre 1 y 64 caracteres.',
  SKU_DUPLICATE: 'Ya existe otro producto con ese SKU.',
  COLOR_NOT_FOUND: 'El color ya no existe.',
  COLOR_NAME_INVALID: 'El nombre del color debe tener entre 1 y 60 caracteres.',
  COLOR_DUPLICATE: 'Este producto ya tiene un color con ese nombre.',
  COLOR_LIMIT_REACHED: 'Cada producto admite un máximo de 5 colores.',
  PUBLISHED_COLOR_REQUIRES_IMAGE_AND_SIZE:
    'Un producto publicado requiere foto y talla inicial al añadir un nuevo color.',
  SIZE_NAME_INVALID: 'La talla debe tener entre 1 y 32 caracteres.',
  SIZE_DUPLICATE: 'Este color ya tiene esa talla registrada.',
  SIZE_LIMIT_REACHED: 'Cada color admite un máximo de 6 tallas.',
  PUBLISH_NO_COLORS: 'Debes añadir al menos un color antes de publicar.',
  PUBLISH_MISSING_IMAGE: 'Todos los colores deben tener una foto activa antes de publicar.',
  PUBLISH_MISSING_SIZE: 'Todos los colores deben tener al menos una talla antes de publicar.',
  CONFIRMATION_INVALID: 'La confirmación expiró, ya fue usada o no coincide con la versión actual.',
  PRODUCT_MUST_BE_DEACTIVATED: 'Solo se puede eliminar permanentemente un producto desactivado.',
  SESSION_STALE: 'La sesión cambió en otro mensaje. Vuelve al menú principal.',
  UPDATE_NOT_CLAIMED: 'Error interno al reclamar el update de Telegram.',
  IMAGE_TOO_LARGE: 'La imagen supera el máximo permitido de 5 MB.',
  IMAGE_UNSUPPORTED_TYPE: 'Formato de imagen no válido. Envía JPEG, PNG o WebP.',
  IMAGE_DIMENSIONS_INVALID: 'Las dimensiones de la imagen deben ser válidas y de hasta 8000 px por lado.',
  IMAGE_DOWNLOAD_FAILED: 'No se pudo descargar la foto desde Telegram. Inténtalo de nuevo.',
  IMAGE_UPLOAD_FAILED: 'No se pudo guardar la foto en Storage. No se modificó el producto.',
  UNKNOWN_ERROR: 'Ocurrió un error inesperado al procesar la operación.',
};

const KNOWN_CODES = new Set<string>(Object.keys(ERROR_MESSAGES_ES));

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly userMessage: string;

  constructor(code: AppErrorCode, customMessage?: string) {
    const userMessage = customMessage ?? ERROR_MESSAGES_ES[code] ?? ERROR_MESSAGES_ES.UNKNOWN_ERROR;
    super(`${code}: ${userMessage}`);
    this.name = 'AppError';
    this.code = code;
    this.userMessage = userMessage;
  }
}

interface SupabaseLikeError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

export function mapPostgresError(err: unknown): AppError {
  if (err instanceof AppError) {
    return err;
  }
  const pgErr = (err ?? {}) as SupabaseLikeError;
  const rawMessage = typeof pgErr.message === 'string' ? pgErr.message.trim() : '';

  if (pgErr.code === 'P0001' || KNOWN_CODES.has(rawMessage)) {
    const token = rawMessage.split(/[\s:]/)[0] ?? '';
    if (KNOWN_CODES.has(token)) {
      return new AppError(token as AppErrorCode);
    }
  }

  for (const code of KNOWN_CODES) {
    if (rawMessage.includes(code)) {
      return new AppError(code as AppErrorCode);
    }
  }

  return new AppError('UNKNOWN_ERROR');
}

export function getUserErrorMessage(err: unknown): string {
  return mapPostgresError(err).userMessage;
}
