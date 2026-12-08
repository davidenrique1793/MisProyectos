import type { Api } from 'grammy';
import type { Update } from 'grammy/types';
import {
  handleCallbackAction,
  handleMenuView,
  handleMessageAction,
  type FlowExecutionOutput,
} from './flows';
import type { BotSession } from './update';

export interface RouteUpdateResult {
  output: FlowExecutionOutput;
  preferEdit: boolean;
  messageId?: number;
  callbackQueryId?: string;
}

export async function routeBotUpdate(params: {
  api: Api;
  userId: number;
  chatId: number;
  update: Update;
  session: BotSession;
}): Promise<RouteUpdateResult> {
  const { update } = params;

  if (update.callback_query) {
    const cq = update.callback_query;
    const data = cq.data ?? 'm:menu';
    const output = await handleCallbackAction({
      userId: params.userId,
      chatId: params.chatId,
      updateId: update.update_id,
      session: params.session,
      data,
    });
    return {
      output,
      preferEdit: Boolean(cq.message?.message_id),
      messageId: cq.message?.message_id,
      callbackQueryId: cq.id,
    };
  }

  if (update.message) {
    const output = await handleMessageAction({
      api: params.api,
      userId: params.userId,
      chatId: params.chatId,
      updateId: update.update_id,
      session: params.session,
      message: update.message,
    });
    return {
      output,
      preferEdit: false,
    };
  }

  return {
    output: await handleMenuView({
      userId: params.userId,
      chatId: params.chatId,
      session: params.session,
    }),
    preferEdit: false,
  };
}
