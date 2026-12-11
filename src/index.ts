import type { Update } from "grammy/types";
import { adminApp } from "./admin/app";
import { createBot } from "./bot";
import { cleanupSessions, usageCheck } from "./cron";
import type { Env, Job } from "./env";
import { kbMcp } from "./kb-mcp";
import { Db } from "./lib/db";
import { indexKbItem } from "./lib/kb";
import { safeEqual } from "./lib/security";
import { sha256 } from "./lib/session";
import { withSettings, writeSettings } from "./lib/settings";
import { telegram } from "./lib/telegram";

export { AgentRun } from "./agent-run";

const admin = adminApp();

export default {
  /** HTTP: Telegram webhook, the dashboard, the knowledge base MCP server, and a health check. */
  async fetch(request, rawEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/health") return new Response("ok");
    const env = await withSettings(rawEnv);

    if (pathname === "/telegram" && request.method === "POST") {
      if (!env.TELEGRAM_WEBHOOK_SECRET) return new Response("Not set up", { status: 503 });
      if (!safeEqual(request.headers.get("x-telegram-bot-api-secret-token"), env.TELEGRAM_WEBHOOK_SECRET)) {
        return new Response("Unauthorized", { status: 401 });
      }
      const raw = await request.text();
      const update = JSON.parse(raw) as Update;
      const from = update.message?.from ?? update.callback_query?.from ?? update.edited_message?.from;
      if (!env.OWNER_TELEGRAM_ID) {
        await claimOwner(env, update);
        return new Response("ok");
      }
      // Ignore everyone but the owner before storing anything.
      if (String(from?.id) !== env.OWNER_TELEGRAM_ID) return new Response("ok");
      // Store and queue; the queue consumer does the work so Telegram gets a fast 200.
      if (await Db.from(env).saveUpdate(update.update_id, raw)) {
        await env.JOBS.send({ type: "update", updateId: update.update_id });
      }
      return new Response("ok");
    }

    if (pathname === "/admin" || pathname.startsWith("/admin/")) return admin.fetch(request, env);
    if (pathname === "/mcp") return kbMcp(request, env);
    if (pathname === "/") return Response.redirect(new URL("/admin", request.url).toString(), 302);
    return new Response("Not found", { status: 404 });
  },

  async queue(batch, rawEnv): Promise<void> {
    const env = await withSettings(rawEnv);
    for (const message of batch.messages) {
      const job = message.body;
      if (job.type === "index") {
        await indexKbItem(env, job.itemId);
      } else {
        const raw = await Db.from(env).getUpdate(job.updateId);
        if (raw) {
          const bot = await createBot(env, { updateId: job.updateId, clientSlug: job.clientSlug });
          await bot.handleUpdate(JSON.parse(raw) as Update);
        }
      }
      message.ack();
    }
  },

  async scheduled(controller, rawEnv): Promise<void> {
    const env = await withSettings(rawEnv);
    if (!env.OWNER_TELEGRAM_ID || !env.ANTHROPIC_API_KEY) return; // not set up yet
    if (controller.cron === "0 4 * * *") await usageCheck(env);
    else await cleanupSessions(env);
  },
} satisfies ExportedHandler<Env, Job>;

/**
 * First-time owner claim. The web setup shows a t.me link with a one-time code; whoever opens it
 * and taps Start becomes the owner. Only possible while no owner is set.
 */
async function claimOwner(env: Env, update: Update) {
  const msg = update.message;
  const code = /^\/start claim_([A-Za-z0-9_-]{16,})$/.exec(msg?.text ?? "")?.[1];
  if (!msg?.from || !code || !env.CLAIM_TOKEN_HASH) return;
  if (Number(env.CLAIM_EXPIRES ?? 0) < Date.now() || !safeEqual(await sha256(code), env.CLAIM_TOKEN_HASH)) {
    await telegram(env)
      .sendMessage(msg.chat.id, "This setup link has expired. Open a new one from the setup page.")
      .catch(() => undefined);
    return;
  }
  await writeSettings(env, { OWNER_TELEGRAM_ID: String(msg.from.id), CLAIM_TOKEN_HASH: "", CLAIM_EXPIRES: "" });
  await telegram(env)
    .sendMessage(msg.chat.id, `✅ You're now the owner of this bot, ${msg.from.first_name}. Go back to the setup page to finish.`)
    .catch(() => undefined);
}
