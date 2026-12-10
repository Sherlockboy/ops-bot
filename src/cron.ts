import type { Env } from "./env";
import { anthropic } from "./lib/claude";
import { Db } from "./lib/db";
import { send } from "./lib/telegram";
import { formatUsage, usageSummary } from "./lib/usage";

/** Safety net: deletes any session this bot created that outlived the deletion window. */
export async function cleanupSessions(env: Env) {
  const api = anthropic(env);
  const maxAge = Number(env.SESSION_DELETE_MINUTES) * 60_000;
  const stale: string[] = [];

  for await (const session of api.beta.sessions.list({ limit: 100 })) {
    if (session.metadata?.app !== "ops-bot") continue;
    if (Date.now() - Date.parse(session.created_at) < maxAge) continue;
    if (session.status === "running" || session.status === "rescheduling") {
      await api.beta.sessions.events.send(session.id, { events: [{ type: "user.interrupt" }] });
      stale.push(`${session.id} (interrupted, deleting next hour)`);
      continue;
    }
    for await (const file of api.beta.files.list({ scope_id: session.id })) {
      await api.beta.files.delete(file.id).catch(() => undefined);
    }
    await api.beta.sessions.delete(session.id);
    stale.push(session.id);
    const runId = session.metadata?.run_id;
    if (runId) await Db.from(env).updateRun(runId, { deleted_at: Date.now() });
  }

  if (stale.length) {
    await send(
      env,
      { chatId: Number(env.OWNER_TELEGRAM_ID) },
      `🧹 Cleanup deleted sessions the normal flow missed:\n${stale.join("\n")}`,
    );
  }

  // Raw Telegram updates are only needed for dedupe and replay.
  await Db.from(env).pruneUpdates(Date.now() - 7 * 24 * 3600_000);
}

/** Daily: warns at 70% and 90% of the monthly credit. */
export async function usageCheck(env: Env) {
  const usage = await usageSummary(env);
  if (usage.share >= 0.7) {
    await send(env, { chatId: Number(env.OWNER_TELEGRAM_ID) }, `${usage.share >= 0.9 ? "⚠️" : "ℹ️"} ${formatUsage(usage)}`);
  }
}
