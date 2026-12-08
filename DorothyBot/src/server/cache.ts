import { revalidateTag } from 'next/cache';
import { getServiceDb } from './db';
import { LIMITS } from './limits';

export interface CacheInvalidationResult {
  invalidated: boolean;
  errorMessage?: string;
}

/**
 * Attempts to invalidate the 'catalog' Next.js cache tag after a committed DB mutation.
 * If revalidation succeeds, clears app_state.cache_dirty; otherwise preserves the dirty flag
 * so subsequent admin activity can retry it.
 */
export async function invalidateCatalogCache(): Promise<CacheInvalidationResult> {
  try {
    revalidateTag(LIMITS.CATALOG_CACHE_TAG);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'revalidateTag failed';
    console.error('[cache] Failed to revalidate catalog tag', { message });
    return { invalidated: false, errorMessage: message };
  }

  try {
    const db = getServiceDb();
    const { error } = await db
      .from('app_state')
      .update({
        cache_dirty: false,
        last_revalidated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', true);

    if (error) {
      console.error('[cache] Revalidated tag but failed to clear cache_dirty', {
        code: error.code,
        message: error.message,
      });
    }
  } catch (err) {
    console.error('[cache] Unexpected error clearing cache_dirty', {
      message: err instanceof Error ? err.message : 'unknown',
    });
  }

  return { invalidated: true };
}

/**
 * Retries catalog cache invalidation if app_state.cache_dirty is currently true.
 */
export async function retryPendingInvalidationIfDirty(): Promise<CacheInvalidationResult> {
  try {
    const db = getServiceDb();
    const { data, error } = await db
      .from('app_state')
      .select('cache_dirty')
      .eq('id', true)
      .maybeSingle();

    if (error) {
      return { invalidated: false, errorMessage: error.message };
    }
    if (!data?.cache_dirty) {
      return { invalidated: true };
    }
    return await invalidateCatalogCache();
  } catch (err) {
    return {
      invalidated: false,
      errorMessage: err instanceof Error ? err.message : 'unknown',
    };
  }
}
