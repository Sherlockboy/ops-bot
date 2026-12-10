import type { Composer } from "grammy";
import { reply, targetOf, type BotContext } from "../context";
import { askQuestion } from "../lib/claude";
import { addKbItem, searchKb } from "../lib/kb";
import { edit } from "../lib/telegram";

export function knowledgeCommands(bot: Composer<BotContext>) {
  bot.command("ask", async (ctx) => {
    const quoted = ctx.msg.reply_to_message?.text ?? ctx.msg.reply_to_message?.caption ?? "";
    const question = [quoted && `Forwarded question:\n${quoted}`, ctx.match.trim()].filter(Boolean).join("\n\n");
    if (!question) return reply(ctx, "Usage: /ask <question>, or reply /ask to a forwarded message.");

    const to = targetOf(ctx);
    const status = await reply(ctx, "🤔 Looking into it…");
    const runId = crypto.randomUUID();
    await ctx.db.createRun({
      id: runId,
      kind: "ask",
      client_slug: ctx.client?.slug ?? null,
      case_id: null,
      chat_id: to.chatId,
      thread_id: to.threadId ?? null,
      status_message_id: status.message_id,
    });

    try {
      const { answer, costUsd } = await askQuestion(ctx.env, question, ctx.client);
      await ctx.env.FILES.put(`answers/${runId}.json`, JSON.stringify({ question, answer }));
      await ctx.db.updateRun(runId, { status: "done", cost_usd: costUsd, ended_at: Date.now() });
      await edit(ctx.env, to.chatId, status.message_id, answer, {
        inline_keyboard: [[{ text: "Save to knowledge base", callback_data: `save:${runId}` }]],
      });
    } catch (e) {
      await ctx.db.updateRun(runId, { status: "failed", error: (e as Error).message, ended_at: Date.now() });
      await edit(ctx.env, to.chatId, status.message_id, `❌ ${(e as Error).message}`);
    }
  });

  bot.command("note", async (ctx) => {
    const personal = /^personal\b/i.test(ctx.match.trim());
    const text = ctx.match.replace(/^personal\b/i, "").trim() || ctx.msg.reply_to_message?.text || "";
    if (!text) return reply(ctx, "Usage: /note <text>, /note personal <text>, or reply /note to a message.");
    const namespace = personal ? "personal" : ctx.client?.slug;
    if (!namespace) return reply(ctx, "Send /note in a client's topic, or use /note personal.");
    const url = /https?:\/\/\S+/.exec(text)?.[0] ?? null;
    await addKbItem(ctx.env, {
      namespace,
      type: url ? "link" : "note",
      title: text.split("\n")[0]!.slice(0, 120),
      body: text,
      source_url: url,
    });
    return reply(ctx, `📝 Saved to ${namespace}.`);
  });

  bot.command("kb", async (ctx) => {
    const query = ctx.match.trim();
    if (!query) return reply(ctx, "Usage: /kb <search terms>");
    const hits = await searchKb(ctx.env, query, { namespace: ctx.client?.slug, limit: 5 });
    if (!hits.length) return reply(ctx, "Nothing found.");
    return reply(
      ctx,
      hits
        .map(
          (h) =>
            `• ${h.title ?? `Item ${h.itemId}`} (${h.namespace}, ${h.type})\n  ${h.text.replace(/\s+/g, " ").slice(0, 200)}${h.sourceUrl ? `\n  ${h.sourceUrl}` : ""}`,
        )
        .join("\n\n"),
    );
  });
}

/** "Save to knowledge base" button under an /ask answer. */
export async function saveAnswer(ctx: BotContext, runId: string) {
  const run = await ctx.db.run(runId);
  const obj = await ctx.env.FILES.get(`answers/${runId}.json`);
  if (!run || !obj) return ctx.answerCallbackQuery({ text: "Answer not found." });
  const { question, answer } = await obj.json<{ question: string; answer: string }>();
  await addKbItem(ctx.env, {
    namespace: run.client_slug ?? "general",
    type: "answer",
    title: question.split("\n").at(-1)!.slice(0, 120),
    body: `Q: ${question}\n\nA: ${answer}`,
    source_url: null,
  });
  await ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: [] } }).catch(() => undefined);
  return ctx.answerCallbackQuery({ text: "Saved." });
}
