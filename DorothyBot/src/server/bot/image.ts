import crypto from 'node:crypto';
import type { Api } from 'grammy';
import { getServiceDb } from '../db';
import { getServerEnv } from '../env';
import { AppError } from '../errors';
import { LIMITS, type AllowedImageMimeType } from '../limits';

export interface ValidatedImageInfo {
  mimeType: AllowedImageMimeType;
  extension: 'jpg' | 'png' | 'webp';
  width: number;
  height: number;
  bytes: number;
}

export interface UploadedImageResult extends ValidatedImageInfo {
  storagePath: string;
}

function readUInt16BE(buf: Uint8Array, offset: number): number {
  return ((buf[offset] ?? 0) << 8) | (buf[offset + 1] ?? 0);
}

function readUInt32BE(buf: Uint8Array, offset: number): number {
  return (
    (((buf[offset] ?? 0) << 24) >>> 0) +
    ((buf[offset + 1] ?? 0) << 16) +
    ((buf[offset + 2] ?? 0) << 8) +
    (buf[offset + 3] ?? 0)
  );
}

function readUInt16LE(buf: Uint8Array, offset: number): number {
  return (buf[offset] ?? 0) | ((buf[offset + 1] ?? 0) << 8);
}

function readAscii(buf: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...buf.slice(start, end));
}

function parsePngDimensions(buf: Uint8Array): { width: number; height: number } | null {
  if (buf.length < 24) return null;
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i += 1) {
    if (buf[i] !== sig[i]) return null;
  }
  if (readAscii(buf, 12, 16) !== 'IHDR') return null;
  const width = readUInt32BE(buf, 16);
  const height = readUInt32BE(buf, 20);
  return { width, height };
}

function parseWebpDimensions(buf: Uint8Array): { width: number; height: number } | null {
  if (buf.length < 25) return null;
  if (readAscii(buf, 0, 4) !== 'RIFF' || readAscii(buf, 8, 12) !== 'WEBP') {
    return null;
  }
  const chunk = readAscii(buf, 12, 16);
  if (chunk === 'VP8 ' && buf.length >= 30) {
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
    const width = readUInt16LE(buf, 26) & 0x3fff;
    const height = readUInt16LE(buf, 28) & 0x3fff;
    return { width, height };
  }
  if (chunk === 'VP8L' && buf.length >= 25) {
    if (buf[20] !== 0x2f) return null;
    const b0 = buf[21] ?? 0;
    const b1 = buf[22] ?? 0;
    const b2 = buf[23] ?? 0;
    const b3 = buf[24] ?? 0;
    const width = 1 + (((b1 & 0x3f) << 8) | b0);
    const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    return { width, height };
  }
  if (chunk === 'VP8X' && buf.length >= 30) {
    const width = 1 + ((buf[24] ?? 0) | ((buf[25] ?? 0) << 8) | ((buf[26] ?? 0) << 16));
    const height = 1 + ((buf[27] ?? 0) | ((buf[28] ?? 0) << 8) | ((buf[29] ?? 0) << 16));
    return { width, height };
  }
  return null;
}

function parseJpegDimensions(buf: Uint8Array): { width: number; height: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 3 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < buf.length && buf[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buf.length) break;
    const marker = buf[offset] ?? 0;
    offset += 1;

    if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }

    if (offset + 1 >= buf.length) break;
    const segmentLength = readUInt16BE(buf, offset);
    if (segmentLength < 2 || offset + segmentLength > buf.length) break;

    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);

    if (isSof && segmentLength >= 7) {
      const height = readUInt16BE(buf, offset + 3);
      const width = readUInt16BE(buf, offset + 5);
      return { width, height };
    }

    offset += segmentLength;
  }
  return null;
}

/**
 * Validates binary image bytes for MIME type (JPEG/PNG/WebP), byte size <= 5 MB,
 * and dimensions <= 8000 px without native image processing dependencies.
 */
export function inspectAndValidateImageBuffer(buffer: Uint8Array): ValidatedImageInfo {
  if (buffer.byteLength <= 0 || buffer.byteLength > LIMITS.MAX_IMAGE_BYTES) {
    throw new AppError('IMAGE_TOO_LARGE');
  }

  const png = parsePngDimensions(buffer);
  if (png) {
    assertValidDimensions(png.width, png.height);
    return {
      mimeType: 'image/png',
      extension: 'png',
      width: png.width,
      height: png.height,
      bytes: buffer.byteLength,
    };
  }

  const webp = parseWebpDimensions(buffer);
  if (webp) {
    assertValidDimensions(webp.width, webp.height);
    return {
      mimeType: 'image/webp',
      extension: 'webp',
      width: webp.width,
      height: webp.height,
      bytes: buffer.byteLength,
    };
  }

  const jpeg = parseJpegDimensions(buffer);
  if (jpeg) {
    assertValidDimensions(jpeg.width, jpeg.height);
    return {
      mimeType: 'image/jpeg',
      extension: 'jpg',
      width: jpeg.width,
      height: jpeg.height,
      bytes: buffer.byteLength,
    };
  }

  throw new AppError('IMAGE_UNSUPPORTED_TYPE');
}

function assertValidDimensions(width: number, height: number): void {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width > LIMITS.MAX_IMAGE_DIMENSION_PX ||
    height > LIMITS.MAX_IMAGE_DIMENSION_PX
  ) {
    throw new AppError('IMAGE_DIMENSIONS_INVALID');
  }
}

async function readBoundedResponseBytes(response: Response, maxBytes: number): Promise<Uint8Array> {
  const contentLength = response.headers.get('content-length');
  if (contentLength) {
    const declared = Number.parseInt(contentLength, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new AppError('IMAGE_TOO_LARGE');
    }
  }

  if (!response.body) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new AppError('IMAGE_TOO_LARGE');
    }
    return new Uint8Array(ab);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new AppError('IMAGE_TOO_LARGE');
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

/**
 * Downloads the compressed Telegram photo, validates bytes/MIME/dimensions,
 * and uploads it to an immutable Storage path without ever persisting Telegram's file_path.
 */
export async function downloadValidateAndUploadTelegramImage(params: {
  api: Api;
  fileId: string;
  reportedFileSize?: number;
  productId: string;
  colorKey: string;
}): Promise<UploadedImageResult> {
  if (
    typeof params.reportedFileSize === 'number' &&
    params.reportedFileSize > LIMITS.MAX_IMAGE_BYTES
  ) {
    throw new AppError('IMAGE_TOO_LARGE');
  }

  const file = await params.api.getFile(params.fileId);
  if (!file.file_path) {
    throw new AppError('IMAGE_DOWNLOAD_FAILED');
  }
  if (typeof file.file_size === 'number' && file.file_size > LIMITS.MAX_IMAGE_BYTES) {
    throw new AppError('IMAGE_TOO_LARGE');
  }

  const { telegramBotToken } = getServerEnv();
  const downloadUrl = `https://api.telegram.org/file/bot${telegramBotToken}/${file.file_path}`;

  let bytes: Uint8Array;
  try {
    const response = await fetch(downloadUrl, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!response.ok) {
      throw new AppError('IMAGE_DOWNLOAD_FAILED');
    }
    bytes = await readBoundedResponseBytes(response, LIMITS.MAX_IMAGE_BYTES);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('IMAGE_DOWNLOAD_FAILED');
  }

  const validated = inspectAndValidateImageBuffer(bytes);
  const storagePath = `products/${params.productId}/${params.colorKey}/${crypto.randomUUID()}.${validated.extension}`;

  const db = getServiceDb();
  const { error } = await db.storage
    .from(LIMITS.STORAGE_BUCKET)
    .upload(storagePath, bytes, {
      contentType: validated.mimeType,
      cacheControl: '31536000',
      upsert: false,
    });

  if (error) {
    console.error('[image] Storage upload failed', {
      code: (error as { statusCode?: string }).statusCode ?? 'unknown',
      message: error.message,
    });
    throw new AppError('IMAGE_UPLOAD_FAILED');
  }

  return {
    ...validated,
    storagePath,
  };
}
