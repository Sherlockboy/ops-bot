import type { Env } from "../env";
import { Db } from "./db";

/** Start of the current credit cycle (UTC), given the day of month it renews. */
export function cycleStart(renewDay: number, now = new Date()): Date {
  const day = Math.min(Math.max(1, renewDay), 28);
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day));
  if (start > now) start.setUTCMonth(start.getUTCMonth() - 1);
  return start;
}

export async function usageSummary(env: Env) {
  const credit = Number(env.MONTHLY_CREDIT_USD);
  const since = cycleStart(Number(env.CREDIT_CYCLE_DAY));
  const spend = await Db.from(env).spendSince(since.getTime());
  return { credit, since, ...spend, share: credit > 0 ? spend.total / credit : 0 };
}

export function formatUsage(u: Awaited<ReturnType<typeof usageSummary>>): string {
  const pct = Math.round(u.share * 100);
  return [
    `💳 $${u.total.toFixed(2)} of $${u.credit} used (${pct}%) since ${u.since.toISOString().slice(0, 10)}`,
    `Investigations $${u.investigate.toFixed(2)} · Questions $${u.ask.toFixed(2)} · Screenshots $${u.ingest.toFixed(2)}`,
    "Estimates from this bot's own runs; the Console shows the exact figure.",
  ].join("\n");
}
