import { getServiceDb } from '../db';
import { mapPostgresError } from '../errors';

export type ClaimUpdateResult =
  | { state: 'claimed'; attempts: number }
  | { state: 'processing'; attempts: number }
  | { state: 'completed'; response: Record<string, unknown> | null };

export interface BotSession {
  flow: string;
  step: string;
  payload: Record<string, unknown>;
  version: number;
  expiresAt: string;
  expired: boolean;
}

export async function claimTelegramUpdate(params: {
  updateId: number;
  userId: number;
  chatId: number;
}): Promise<ClaimUpdateResult> {
  const db = getServiceDb();
  const { data, error } = await db.rpc('bot_claim_update', {
    p_update_id: params.updateId,
    p_user_id: params.userId,
    p_chat_id: params.chatId,
  });

  if (error) {
    throw mapPostgresError(error);
  }

  return data as ClaimUpdateResult;
}

export async function finishTelegramUpdate(params: {
  updateId: number;
  status: 'completed' | 'failed';
  response?: Record<string, unknown> | null;
  errorCode?: string | null;
}): Promise<void> {
  const db = getServiceDb();
  const { error } = await db.rpc('bot_finish_update', {
    p_update_id: params.updateId,
    p_status: params.status,
    p_response: params.response ?? null,
    p_error_code: params.errorCode ?? null,
  });

  if (error) {
    console.error('[bot/update] Failed finishing telegram_updates row', {
      updateId: params.updateId,
      code: error.code,
      message: error.message,
    });
  }
}

export async function loadBotSession(params: {
  userId: number;
  chatId: number;
}): Promise<BotSession> {
  const db = getServiceDb();
  const { data, error } = await db.rpc('bot_session_load', {
    p_user_id: params.userId,
    p_chat_id: params.chatId,
  });

  if (error) {
    throw mapPostgresError(error);
  }

  const raw = data as {
    expired: boolean;
    flow: string;
    step: string;
    payload: Record<string, unknown> | null;
    version: number;
    expires_at: string;
  };

  return {
    expired: Boolean(raw.expired),
    flow: raw.flow,
    step: raw.step,
    payload: raw.payload ?? {},
    version: raw.version,
    expiresAt: raw.expires_at,
  };
}

export async function saveBotSession(params: {
  userId: number;
  chatId: number;
  expectedVersion: number;
  flow: string;
  step: string;
  payload?: Record<string, unknown>;
}): Promise<BotSession> {
  const db = getServiceDb();
  const { data, error } = await db.rpc('bot_session_save', {
    p_user_id: params.userId,
    p_chat_id: params.chatId,
    p_expected_version: params.expectedVersion,
    p_flow: params.flow,
    p_step: params.step,
    p_payload: params.payload ?? {},
  });

  if (error) {
    throw mapPostgresError(error);
  }

  const raw = data as {
    flow: string;
    step: string;
    payload: Record<string, unknown> | null;
    version: number;
    expires_at: string;
  };

  return {
    expired: false,
    flow: raw.flow,
    step: raw.step,
    payload: raw.payload ?? {},
    version: raw.version,
    expiresAt: raw.expires_at,
  };
}
