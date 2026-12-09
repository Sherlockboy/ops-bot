import { Api, GrammyError, InputFile } from "grammy";
import type { InlineKeyboardMarkup } from "grammy/types";
import type { Env } from "../env";

export function telegram(env: Env) {
  return new Api(env.TELEGRAM_BOT_TOKEN);
}

export interface Target {
  chatId: number;
  threadId?: number | null;
}

type SendOpts = { replyMarkup?: InlineKeyboardMarkup; prefix?: string };

const MAX_MESSAGE = 4000;

/** Splits long text into Telegram-sized messages on line breaks. */
export function splitMessage(text: string, max = MAX_MESSAGE): string[] {
  if (text.length <= max) return [text];
  const parts: string[] = [];
  let rest = text;
  while (rest.length > max) {
    let cut = rest.lastIndexOf("\n", max);
    if (cut < max / 2) cut = max;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n/, "");
  }
  if (rest) parts.push(rest);
  return parts;
}

function isThreadError(e: unknown) {
  return e instanceof GrammyError && /thread not found|message thread/i.test(e.description);
}

/**
 * Sends text to a topic. If the topic can't be used (private-chat topics are new
 * and occasionally fail), falls back to the main chat with a prefix.
 */
export async function send(env: Env, to: Target, text: string, opts: SendOpts = {}) {
  const api = telegram(env);
  const parts = splitMessage(text);
  let last: { message_id: number } | undefined;
  for (const [i, part] of parts.entries()) {
    const markup = i === parts.length - 1 ? opts.replyMarkup : undefined;
    try {
      last = await api.sendMessage(to.chatId, part, {
        message_thread_id: to.threadId ?? undefined,
        reply_markup: markup,
        link_preview_options: { is_disabled: true },
      });
    } catch (e) {
      if (!to.threadId || !isThreadError(e)) throw e;
      last = await api.sendMessage(to.chatId, opts.prefix ? `${opts.prefix} ${part}` : part, {
        reply_markup: markup,
        link_preview_options: { is_disabled: true },
      });
    }
  }
  return last!;
}

export async function edit(env: Env, chatId: number, messageId: number, text: string, replyMarkup?: InlineKeyboardMarkup) {
  try {
    await telegram(env).editMessageText(chatId, messageId, text.slice(0, MAX_MESSAGE), {
      reply_markup: replyMarkup,
      link_preview_options: { is_disabled: true },
    });
  } catch (e) {
    // "message is not modified" is harmless; anything else is worth surfacing.
    if (!(e instanceof GrammyError && /not modified/i.test(e.description))) throw e;
  }
}

export async function sendFile(
  env: Env,
  to: Target,
  file: { name: string; content: string },
  caption: string,
  replyMarkup?: InlineKeyboardMarkup,
) {
  const api = telegram(env);
  const doc = () => new InputFile(new TextEncoder().encode(file.content), file.name);
  const extra = { caption: caption.slice(0, 1024), reply_markup: replyMarkup };
  try {
    return await api.sendDocument(to.chatId, doc(), { ...extra, message_thread_id: to.threadId ?? undefined });
  } catch (e) {
    if (!to.threadId || !isThreadError(e)) throw e;
    return api.sendDocument(to.chatId, doc(), extra);
  }
}

/** Downloads a file the user sent to the bot. */
export async function downloadFile(env: Env, fileId: string): Promise<ArrayBuffer> {
  const file = await telegram(env).getFile(fileId);
  const res = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${file.file_path}`);
  if (!res.ok) throw new Error(`Telegram file download failed: ${res.status}`);
  return res.arrayBuffer();
}

export function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
