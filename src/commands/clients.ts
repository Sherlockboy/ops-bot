import type { Composer } from "grammy";
import { reply, type BotContext } from "../context";
import { CLIENT_FIELDS } from "../lib/db";

const SLUG = /^[a-z0-9][a-z0-9_-]{1,31}$/;
const LIST_FIELDS = ["linear_teams", "sentry", "repos", "senders"];

const USAGE = [
  "/client list",
  "/client add <slug> <name> — creates the client and its topic",
  "/client set <slug> <field> <value>",
  `  fields: ${CLIENT_FIELDS.join(", ")}`,
  "  lists take comma-separated values, e.g. repos github:org/api, gitlab:org/web",
  "/client topics — creates topics for clients that don't have one",
].join("\n");

async function createTopic(ctx: BotContext, name: string): Promise<number | null> {
  try {
    const topic = await ctx.api.createForumTopic(ctx.chat!.id, name);
    return topic.message_thread_id;
  } catch {
    return null;
  }
}

export function clientCommands(bot: Composer<BotContext>) {
  bot.command("client", async (ctx) => {
    const [sub, slug, ...rest] = ctx.match.trim().split(/\s+/);
    const value = rest.join(" ").trim();

    switch (sub) {
      case "list": {
        if (!ctx.clients.length) return reply(ctx, "No clients yet.\n\n" + USAGE);
        return reply(
          ctx,
          ctx.clients
            .map(
              (c) =>
                `• ${c.name} (#${c.slug})${c.topic_id ? "" : " — no topic"}\n  repos: ${c.repos.join(", ") || "none"} · linear: ${c.linear_teams.join(", ") || "none"}`,
            )
            .join("\n"),
        );
      }
      case "add": {
        if (!slug || !SLUG.test(slug) || !value)
          return reply(ctx, "Usage: /client add <slug> <name>\nSlug: lowercase letters, digits, - or _.");
        if (ctx.clients.some((c) => c.slug === slug)) return reply(ctx, `#${slug} already exists.`);
        const topicId = await createTopic(ctx, value);
        await ctx.db.addClient(slug, value, topicId);
        return reply(
          ctx,
          topicId
            ? `✅ ${value} added with its own topic. Configure it with /client set ${slug} …`
            : `✅ ${value} added, but the topic couldn't be created. Turn on topics for this bot in @BotFather, then run /client topics.`,
        );
      }
      case "set": {
        const field = rest[0] as (typeof CLIENT_FIELDS)[number];
        const raw = rest.slice(1).join(" ").trim();
        if (!slug || !CLIENT_FIELDS.includes(field)) return reply(ctx, USAGE);
        if (!ctx.clients.some((c) => c.slug === slug)) return reply(ctx, `Unknown client #${slug}.`);
        const parsed = LIST_FIELDS.includes(field)
          ? raw
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : field === "topic_id"
            ? Number(raw) || null
            : raw || null;
        await ctx.db.setClientField(slug, field, parsed);
        return reply(ctx, `Updated ${field} for #${slug}.`);
      }
      case "topics": {
        const missing = ctx.clients.filter((c) => !c.topic_id);
        if (!missing.length) return reply(ctx, "Every client has a topic.");
        const done: string[] = [];
        for (const c of missing) {
          const id = await createTopic(ctx, c.name);
          if (id) {
            await ctx.db.setClientField(c.slug, "topic_id", id);
            done.push(c.name);
          }
        }
        return reply(
          ctx,
          done.length
            ? `Created topics: ${done.join(", ")}`
            : "Couldn't create topics. Turn on topics for this bot in @BotFather.",
        );
      }
      default:
        return reply(ctx, USAGE);
    }
  });
}
