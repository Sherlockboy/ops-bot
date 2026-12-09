import type { Context } from "grammy";
import type { InlineKeyboardMarkup } from "grammy/types";
import type { Env } from "./env";
import type { Client, Db } from "./lib/db";
import { send, type Target } from "./lib/telegram";

export interface BotContext extends Context {
  env: Env;
  db: Db;
  clients: Client[];
  /** The client this message belongs to, if it could be resolved. */
  client: Client | null;
}

/** Where to answer: the chat and topic the update came from. */
export function targetOf(ctx: BotContext): Target {
  const msg = ctx.msg ?? ctx.callbackQuery?.message;
  return { chatId: ctx.chat!.id, threadId: msg?.message_thread_id ?? null };
}

export function reply(ctx: BotContext, text: string, replyMarkup?: InlineKeyboardMarkup) {
  return send(ctx.env, targetOf(ctx), text, {
    replyMarkup,
    prefix: ctx.client ? `[${ctx.client.slug}]` : undefined,
  });
}

/** Replies and returns null when the command needs a client but none was resolved. */
export async function requireClient(ctx: BotContext): Promise<Client | null> {
  if (ctx.client) return ctx.client;
  await reply(ctx, "Which client? Send this in a client's topic, or add #slug to the message.");
  return null;
}
