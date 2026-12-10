import type { Update } from "grammy/types";
import { adminApp } from "./admin/app";
import { createBot } from "./bot";
import { cleanupSessions, usageCheck } from "./cron";
import type { Env, Job } from "./env";
import { kbMcp } from "./kb-mcp";
import { Db } from "./lib/db";
import { indexKbItem } from "./lib/kb";
import { safeEqual } from "./lib/security";

export { AgentRun } from "./agent-run";

const admin = adminApp();

export default {
  /** HTTP: Telegram webhook, the dashboard, the knowledge base MCP server, and a health check. */
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname === "/telegram" && request.method === "POST") {
      if (!safeEqual(request.headers.get("x-telegram-bot-api-secret-token"), env.TELEGRAM_WEBHOOK_SECRET)) {
        return new Response("Unauthorized", { status: 401 });
      }
      const raw = await request.text();
      const update = JSON.parse(raw) as Update;
      const from = update.message?.from ?? update.callback_query?.from ?? update.edited_message?.from;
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
    if (pathname === "/health") return new Response("ok");
    return new Response("Not found", { status: 404 });
  },

  async queue(batch, env): Promise<void> {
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

  async scheduled(controller, env): Promise<void> {
    if (controller.cron === "0 4 * * *") await usageCheck(env);
    else await cleanupSessions(env);
  },
} satisfies ExportedHandler<Env, Job>;
