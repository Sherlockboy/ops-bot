import type { Composer } from "grammy";
import { reply, requireClient, targetOf, type BotContext } from "../context";
import type { Env } from "../env";
import type { Case, Client, Db } from "../lib/db";
import { send, type Target } from "../lib/telegram";

const ago = (ms: number) => {
  const min = Math.round((Date.now() - ms) / 60_000);
  return min < 60 ? `${min} min ago` : min < 1440 ? `${Math.round(min / 60)} h ago` : `${Math.round(min / 1440)} d ago`;
};

/** Starts an AgentRun for a case. Shared by /investigate and the report buttons. */
export async function startInvestigation(
  env: Env,
  db: Db,
  client: Client,
  kase: Case,
  to: Target,
  opts: { hint?: string; deep?: boolean } = {},
) {
  const items = await db.items(kase.id);
  if (!items.length) return send(env, to, `Case #${kase.id} is empty. Forward messages or add notes first.`);
  if (await db.activeRunForCase(kase.id))
    return send(env, to, `Case #${kase.id} is already being investigated. /status shows progress.`);

  const runId = crypto.randomUUID();
  const status = await send(
    env,
    to,
    `Case #${kase.id} · ⏳ Starting investigation (${items.length} items${opts.deep ? ", deep" : ""})…`,
  );
  await db.createRun({
    id: runId,
    kind: "investigate",
    client_slug: client.slug,
    case_id: kase.id,
    chat_id: to.chatId,
    thread_id: to.threadId ?? null,
    status_message_id: status.message_id,
  });

  try {
    const stub = env.AGENT_RUN.get(env.AGENT_RUN.idFromName(runId));
    await stub.start(runId, { hint: opts.hint, model: opts.deep ? env.MODEL_DEEP : undefined });
  } catch (e) {
    await db.updateRun(runId, { status: "failed", error: (e as Error).message, ended_at: Date.now() });
    await send(env, to, `❌ Couldn't start the agent: ${(e as Error).message}`);
  }
}

export function caseCommands(bot: Composer<BotContext>) {
  bot.command("case", async (ctx) => {
    const client = await requireClient(ctx);
    if (!client) return;
    const [sub, ...rest] = ctx.match.trim().split(/\s+/);
    const arg = rest.join(" ").trim();

    switch (sub) {
      case "new": {
        const kase = await ctx.db.newCase(client.slug, arg || null);
        return reply(ctx, `🆕 Case #${kase.id}${arg ? `: ${arg}` : ""} opened for ${client.name}.`);
      }
      case "list": {
        const cases = await ctx.db.recentCases(client.slug);
        if (!cases.length) return reply(ctx, "No cases yet.");
        return reply(
          ctx,
          cases.map((c) => `#${c.id} · ${c.status} · ${c.title ?? "untitled"} · ${ago(c.updated_at)}`).join("\n"),
        );
      }
      case "close":
      case "purge": {
        const kase = await ctx.db.openCase(client.slug);
        if (!kase) return reply(ctx, "No open case.");
        if (sub === "close") {
          await ctx.db.setCaseStatus(kase.id, "closed");
          return reply(ctx, `Case #${kase.id} closed.`);
        }
        const keys = await ctx.db.purgeCase(kase.id);
        if (keys.length) await ctx.env.FILES.delete(keys);
        return reply(
          ctx,
          `Case #${kase.id} closed and its messages and files deleted. Reports in Drive and the knowledge base are kept.`,
        );
      }
      default: {
        const kase = await ctx.db.openCase(client.slug);
        if (!kase) return reply(ctx, `No open case for ${client.name}. Send a message here to start one.`);
        const items = await ctx.db.items(kase.id);
        const lines = items.map(
          (i, n) =>
            `${n + 1}. ${i.kind}${i.forward_from ? ` from ${i.forward_from}` : ""}: ${(i.text ?? "").replace(/\s+/g, " ").slice(0, 80)}`,
        );
        return reply(ctx, [`📁 Case #${kase.id} · ${kase.status} · ${kase.title ?? "untitled"}`, ...lines].join("\n"));
      }
    }
  });

  bot.command("investigate", async (ctx) => {
    const client = await requireClient(ctx);
    if (!client) return;
    const kase = await ctx.db.openCase(client.slug);
    if (!kase) return reply(ctx, "No open case. Forward the issue details here first.");
    const deep = /^deep\b/i.test(ctx.match.trim());
    const hint = ctx.match.replace(/^deep\b/i, "").trim() || undefined;
    await startInvestigation(ctx.env, ctx.db, client, kase, targetOf(ctx), { hint, deep });
  });

  bot.command("stop", async (ctx) => {
    const client = await requireClient(ctx);
    if (!client) return;
    const kase = await ctx.db.openCase(client.slug);
    const run = kase && (await ctx.db.activeRunForCase(kase.id));
    if (!run) return reply(ctx, "Nothing is running for this client.");
    await ctx.env.AGENT_RUN.get(ctx.env.AGENT_RUN.idFromName(run.id)).stop();
    return reply(ctx, `Stopping case #${run.case_id}. The session will be deleted.`);
  });

  bot.command("status", async (ctx) => {
    const runs = await ctx.db.activeRuns();
    if (!runs.length) return reply(ctx, "No investigations running.");
    return reply(
      ctx,
      runs.map((r) => `#${r.case_id} · ${r.client_slug} · ${r.status} · started ${ago(r.started_at)}`).join("\n"),
    );
  });
}
