import { Bot } from "grammy";
import { caseCommands, startInvestigation } from "./commands/cases";
import { clientCommands } from "./commands/clients";
import { helpCommands } from "./commands/help";
import { knowledgeCommands, saveAnswer } from "./commands/knowledge";
import { reply, targetOf, type BotContext } from "./context";
import type { Env } from "./env";
import { Db } from "./lib/db";
import { forwardedFrom, ingestMessage } from "./lib/ingest";
import { resolveClient } from "./lib/router";

let botInfo: Bot["botInfo"] | undefined;

/**
 * Builds the bot for one update. `clientSlug` is set when the update is replayed
 * after the user picked a client from the inline keyboard.
 */
export async function createBot(env: Env, opts: { updateId?: number; clientSlug?: string } = {}) {
  const bot = new Bot<BotContext>(env.TELEGRAM_BOT_TOKEN, { botInfo });
  if (!botInfo) {
    await bot.init();
    botInfo = bot.botInfo;
  }

  // Only the owner may use the bot. The webhook already checks this; this is a second line.
  bot.use(async (ctx, next) => {
    if (String(ctx.from?.id) !== env.OWNER_TELEGRAM_ID) return;
    ctx.env = env;
    ctx.db = Db.from(env);
    ctx.clients = await ctx.db.clients();
    const msg = ctx.msg;
    ctx.client = opts.clientSlug
      ? (ctx.clients.find((c) => c.slug === opts.clientSlug) ?? null)
      : (resolveClient(ctx.clients, {
          threadId: msg?.message_thread_id ?? ctx.callbackQuery?.message?.message_thread_id,
          text: msg?.text ?? msg?.caption,
          forwardFrom: msg ? forwardedFrom(msg) : undefined,
        })?.client ?? null);
    await next();
  });

  helpCommands(bot);
  caseCommands(bot);
  knowledgeCommands(bot);
  clientCommands(bot);

  bot.on("callback_query:data", async (ctx) => {
    const [action, a, b] = ctx.callbackQuery.data.split(":");
    switch (action) {
      case "pick": {
        // Replay the stored update with the chosen client.
        await ctx.env.JOBS.send({ type: "update", updateId: Number(b), clientSlug: a });
        await ctx.editMessageText(`Routing to #${a}…`).catch(() => undefined);
        return ctx.answerCallbackQuery();
      }
      case "save":
        return saveAnswer(ctx, a!);
      case "rerun":
      case "deep": {
        const kase = await ctx.db.getCase(Number(a));
        const client = kase && ctx.clients.find((c) => c.slug === kase.client_slug);
        await ctx.answerCallbackQuery();
        if (!kase || !client) return reply(ctx, "Case not found.");
        if (kase.status === "closed") return reply(ctx, `Case #${kase.id} is closed.`);
        return startInvestigation(ctx.env, ctx.db, client, kase, targetOf(ctx), { deep: action === "deep" });
      }
      case "close": {
        await ctx.db.setCaseStatus(Number(a), "closed");
        await ctx.answerCallbackQuery({ text: `Case #${a} closed.` });
        return ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: [] } }).catch(() => undefined);
      }
      default:
        return ctx.answerCallbackQuery();
    }
  });

  // Anything that isn't a command goes into the client's open case.
  bot.on("message", async (ctx) => {
    if (ctx.msg.text?.startsWith("/")) return reply(ctx, "Unknown command. /help lists them.");

    if (!ctx.client) {
      if (!ctx.clients.length) return reply(ctx, "Add a client first: /client add <slug> <name>");
      return reply(ctx, "Which client is this for?", {
        inline_keyboard: chunk(
          ctx.clients.map((c) => ({ text: c.name, callback_data: `pick:${c.slug}:${opts.updateId}` })),
          2,
        ),
      });
    }

    try {
      const result = await ingestMessage(ctx.env, ctx.db, ctx.client, ctx.msg);
      await ctx.db.logCost(ctx.client.slug, result.costUsd);
      const count = (await ctx.db.items(result.case.id)).length;
      return reply(ctx, `➕ ${result.item} added to case #${result.case.id} · ${count} item${count === 1 ? "" : "s"}`);
    } catch (e) {
      return reply(ctx, `❌ ${(e as Error).message}`);
    }
  });

  bot.catch(async (err) => {
    console.error("Bot error", err.error);
    await reply(err.ctx, `❌ Something went wrong: ${(err.error as Error).message ?? err.error}`).catch(() => undefined);
  });

  return bot;
}

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}
