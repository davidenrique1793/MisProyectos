import { getServiceDb } from './db';
import { LIMITS } from './limits';

export interface CleanupSweepReport {
  tasksProcessed: number;
  tasksCompleted: number;
  tasksFailed: number;
  orphansRemoved: number;
}

interface DueCleanupTask {
  id: string;
  storage_path: string;
  image_asset_id: string | null;
  attempts: number;
}

function computeNextRetryIso(attemptsNext: number): string {
  const delayMinutes = Math.min(60 * 24, 15 * 2 ** Math.max(0, attemptsNext - 1));
  return new Date(Date.now() + delayMinutes * 60 * 1000).toISOString();
}

async function listBucketFilesBounded(maxObjects: number): Promise<
  Array<{ path: string; ageReferenceIso: string | null }>
> {
  const db = getServiceDb();
  const results: Array<{ path: string; ageReferenceIso: string | null }> = [];
  const prefixesToScan: string[] = ['products'];

  while (prefixesToScan.length > 0 && results.length < maxObjects) {
    const prefix = prefixesToScan.shift()!;
    const { data, error } = await db.storage
      .from(LIMITS.STORAGE_BUCKET)
      .list(prefix, { limit: Math.min(100, maxObjects - results.length + 20) });

    if (error || !data) {
      continue;
    }

    for (const entry of data) {
      if (results.length >= maxObjects) break;
      const fullPath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id === null) {
        prefixesToScan.push(fullPath);
      } else {
        results.push({
          path: fullPath,
          ageReferenceIso: entry.created_at ?? entry.updated_at ?? null,
        });
      }
    }
  }

  return results;
}

/**
 * Executes a bounded sweep of:
 * 1) Up to 10 due cleanup_tasks (verifying no active image_assets reference exists).
 * 2) Up to 100 Storage objects, deleting unreferenced orphans older than 24 hours.
 */
export async function runBoundedCleanupSweep(): Promise<CleanupSweepReport> {
  const report: CleanupSweepReport = {
    tasksProcessed: 0,
    tasksCompleted: 0,
    tasksFailed: 0,
    orphansRemoved: 0,
  };

  const db = getServiceDb();
  const nowIso = new Date().toISOString();

  // 1. Process due cleanup_tasks (max 10 per invocation)
  const { data: dueTasks, error: fetchError } = await db
    .from('cleanup_tasks')
    .select('id, storage_path, image_asset_id, attempts')
    .in('status', ['pending', 'failed'])
    .lte('run_after', nowIso)
    .lt('attempts', LIMITS.CLEANUP_MAX_ATTEMPTS)
    .order('run_after', { ascending: true })
    .limit(LIMITS.CLEANUP_BATCH_TASKS);

  if (fetchError) {
    console.error('[cleanup] Failed querying due cleanup_tasks', {
      message: fetchError.message,
    });
  } else {
    for (const task of (dueTasks ?? []) as DueCleanupTask[]) {
      report.tasksProcessed += 1;
      const nextAttempts = task.attempts + 1;

      // Never delete an object still referenced by an active image_assets row.
      const { data: activeRef, error: activeErr } = await db
        .from('image_assets')
        .select('id')
        .eq('storage_path', task.storage_path)
        .eq('status', 'active')
        .maybeSingle();

      if (activeErr) {
        report.tasksFailed += 1;
        await db
          .from('cleanup_tasks')
          .update({
            status: 'failed',
            attempts: nextAttempts,
            last_error: activeErr.message.slice(0, 300),
            run_after: computeNextRetryIso(nextAttempts),
            updated_at: new Date().toISOString(),
          })
          .eq('id', task.id);
        continue;
      }

      if (activeRef) {
        report.tasksCompleted += 1;
        await db
          .from('cleanup_tasks')
          .update({
            status: 'completed',
            attempts: nextAttempts,
            last_error: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', task.id);
        continue;
      }

      const { error: removeErr } = await db.storage
        .from(LIMITS.STORAGE_BUCKET)
        .remove([task.storage_path]);

      if (removeErr) {
        report.tasksFailed += 1;
        const msg = removeErr.message.slice(0, 300);
        await db
          .from('cleanup_tasks')
          .update({
            status: 'failed',
            attempts: nextAttempts,
            last_error: msg,
            run_after: computeNextRetryIso(nextAttempts),
            updated_at: new Date().toISOString(),
          })
          .eq('id', task.id);

        if (nextAttempts >= LIMITS.CLEANUP_MAX_ATTEMPTS) {
          console.error('[cleanup] Task reached max retry attempts', {
            taskId: task.id,
            storagePath: task.storage_path,
            attempts: nextAttempts,
          });
        }
        continue;
      }

      report.tasksCompleted += 1;
      const completedAt = new Date().toISOString();
      await db
        .from('cleanup_tasks')
        .update({
          status: 'completed',
          attempts: nextAttempts,
          last_error: null,
          updated_at: completedAt,
        })
        .eq('id', task.id);

      await db
        .from('image_assets')
        .update({ status: 'deleted', updated_at: completedAt })
        .eq('storage_path', task.storage_path)
        .eq('status', 'pending_delete');
    }
  }

  // 2. Bounded orphan sweep (max 100 objects, > 24h without active/pending DB reference)
  try {
    const listedObjects = await listBucketFilesBounded(LIMITS.CLEANUP_BATCH_OBJECTS);
    const cutoffMs = Date.now() - LIMITS.CLEANUP_GRACE_HOURS * 60 * 60 * 1000;
    const oldObjects = listedObjects.filter((obj) => {
      if (!obj.ageReferenceIso) return false;
      const ts = Date.parse(obj.ageReferenceIso);
      return Number.isFinite(ts) && ts <= cutoffMs;
    });

    if (oldObjects.length > 0) {
      const candidatePaths = oldObjects.map((o) => o.path);
      const [{ data: referencedAssets }, { data: pendingTasks }] = await Promise.all([
        db
          .from('image_assets')
          .select('storage_path')
          .in('storage_path', candidatePaths)
          .in('status', ['active', 'pending_delete']),
        db
          .from('cleanup_tasks')
          .select('storage_path')
          .in('storage_path', candidatePaths)
          .in('status', ['pending', 'failed']),
      ]);

      const protectedPaths = new Set<string>([
        ...(referencedAssets ?? []).map((r) => String(r.storage_path)),
        ...(pendingTasks ?? []).map((r) => String(r.storage_path)),
      ]);

      const orphanPaths = candidatePaths.filter((p) => !protectedPaths.has(p));
      if (orphanPaths.length > 0) {
        const { error: orphanRemoveErr } = await db.storage
          .from(LIMITS.STORAGE_BUCKET)
          .remove(orphanPaths);
        if (orphanRemoveErr) {
          console.error('[cleanup] Failed removing orphan objects', {
            message: orphanRemoveErr.message,
            count: orphanPaths.length,
          });
        } else {
          report.orphansRemoved = orphanPaths.length;
        }
      }
    }
  } catch (err) {
    console.error('[cleanup] Unexpected error during orphan sweep', {
      message: err instanceof Error ? err.message : 'unknown',
    });
  }

  return report;
}
