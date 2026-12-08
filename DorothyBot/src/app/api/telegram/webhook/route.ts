import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { Api } from 'grammy';
import type { Update } from 'grammy/types';
import { isAdminActive } from '@/server/catalog/queries';
import { routeBotUpdate } from '@/server/bot/callbacks';
import {
  claimTelegramUpdate,
  finishTelegramUpdate,
  loadBotSession,
} from '@/server/bot/update';
import { deliverBotView } from '@/server/bot/views';
import { getServerEnv } from '@/server/env';
import { mapPostgresError } from '@/server/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function verifyWebhookSecret(provided: string | null, expected: string): boolean {
  if (!provided || !expected) return false;
  const providedDigest = crypto.createHash('sha256').update(provided).digest();
  const expectedDigest = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

function extractActorAndChat(update: Update): {
  userId: number | null;
  chatId: number | null;
  chatType: string | null;
  callbackQueryId?: string;
  messageId?: number;
} {
  if (update.callback_query) {
    const cq = update.callback_query;
    return {
      userId: cq.from?.id ?? null,
      chatId: cq.message?.chat.id ?? null,
      chatType: cq.message?.chat.type ?? null,
      callbackQueryId: cq.id,
      messageId: cq.message?.message_id,
    };
  }
  if (update.message) {
    return {
      userId: update.message.from?.id ?? null,
      chatId: update.message.chat.id,
      chatType: update.message.chat.type,
    };
  }
  return { userId: null, chatId: null, chatType: null };
}

export async function POST(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();

  let env;
  try {
    env = getServerEnv();
  } catch {
    return NextResponse.json({ ok: false, error: 'server_misconfigured' }, { status: 500 });
  }

  const secretHeader = request.headers.get('x-telegram-bot-api-secret-token');
  if (!verifyWebhookSecret(secretHeader, env.telegramWebhookSecret)) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  let update: Update;
  try {
    update = (await request.json()) as Update;
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid_json' }, { status: 400 });
  }

  if (!update || typeof update.update_id !== 'number') {
    return NextResponse.json({ ok: false, error: 'invalid_update' }, { status: 400 });
  }

  const actor = extractActorAndChat(update);
  if (!actor.userId || !actor.chatId || actor.chatType !== 'private') {
    return NextResponse.json({ ok: true, ignored: 'non_private_or_unsupported' });
  }

  let isAllowed = false;
  try {
    isAllowed = await isAdminActive(actor.userId);
  } catch (err) {
    console.error('[webhook] Failed checking admin allowlist', {
      updateId: update.update_id,
      message: err instanceof Error ? err.message : 'unknown',
    });
    return NextResponse.json({ ok: false }, { status: 500 });
  }

  if (!isAllowed) {
    console.warn('[webhook] Rejected unauthorized user', {
      updateId: update.update_id,
      userId: actor.userId,
    });
    return NextResponse.json({ ok: true, ignored: 'admin_unauthorized' });
  }

  const api = new Api(env.telegramBotToken);

  let claim;
  try {
    claim = await claimTelegramUpdate({
      updateId: update.update_id,
      userId: actor.userId,
      chatId: actor.chatId,
    });
  } catch (err) {
    const appErr = mapPostgresError(err);
    console.error('[webhook] Claim failed', {
      updateId: update.update_id,
      code: appErr.code,
    });
    return NextResponse.json({ ok: false }, { status: 500 });
  }

  if (claim.state === 'completed' || claim.state === 'processing') {
    if (actor.callbackQueryId) {
      await api
        .answerCallbackQuery(actor.callbackQueryId, {
          text: claim.state === 'completed' ? 'Ya procesado.' : 'Procesando...',
        })
        .catch(() => {});
    }
    return NextResponse.json({ ok: true, deduplicated: claim.state });
  }

  try {
    const session = await loadBotSession({
      userId: actor.userId,
      chatId: actor.chatId,
    });

    const routed = await routeBotUpdate({
      api,
      userId: actor.userId,
      chatId: actor.chatId,
      update,
      session,
    });

    if (routed.callbackQueryId) {
      await api
        .answerCallbackQuery(
          routed.callbackQueryId,
          routed.output.callbackAlert ? { text: routed.output.callbackAlert } : undefined
        )
        .catch(() => {});
    }

    const delivered = await deliverBotView({
      api,
      chatId: actor.chatId,
      messageId: routed.messageId,
      preferEdit: routed.preferEdit,
      view: routed.output.view,
    });

    await finishTelegramUpdate({
      updateId: update.update_id,
      status: 'completed',
      response: {
        messageId: delivered.messageId,
        durationMs: Date.now() - startedAt,
      },
    });

    console.info('[webhook] Processed update', {
      updateId: update.update_id,
      durationMs: Date.now() - startedAt,
      state: 'completed',
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const appErr = mapPostgresError(err);

    await finishTelegramUpdate({
      updateId: update.update_id,
      status: 'failed',
      errorCode: appErr.code,
    });

    console.error('[webhook] Update execution failed', {
      updateId: update.update_id,
      code: appErr.code,
      durationMs: Date.now() - startedAt,
    });

    if (actor.callbackQueryId) {
      await api
        .answerCallbackQuery(actor.callbackQueryId, {
          text: appErr.userMessage.slice(0, 190),
          show_alert: true,
        })
        .catch(() => {});
    } else {
      await api
        .sendMessage(actor.chatId, `⚠️ ${appErr.userMessage}`)
        .catch(() => {});
    }

    return NextResponse.json({ ok: true, errorCode: appErr.code });
  }
}
