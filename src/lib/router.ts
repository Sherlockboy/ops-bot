import type { Client } from "./db";

export interface RouteInput {
  threadId?: number;
  text?: string;
  forwardFrom?: string;
}

export type Route = { client: Client; via: "hashtag" | "topic" | "sender" } | null;

/**
 * Picks the client a message belongs to.
 * Order: #slug hashtag, then the Telegram topic, then the forwarded sender.
 * Returns null when nothing matches; the bot then shows a picker.
 */
export function resolveClient(clients: Client[], input: RouteInput): Route {
  const tags = [...(input.text ?? "").matchAll(/(?:^|\s)#([a-z0-9][a-z0-9_-]*)/gi)].map((m) => m[1]!.toLowerCase());
  for (const tag of tags) {
    const client = clients.find((c) => c.slug === tag);
    if (client) return { client, via: "hashtag" };
  }

  if (input.threadId) {
    const client = clients.find((c) => c.topic_id === input.threadId);
    if (client) return { client, via: "topic" };
  }

  if (input.forwardFrom) {
    const from = normalize(input.forwardFrom);
    const client = clients.find((c) => c.senders.some((s) => normalize(s) === from));
    if (client) return { client, via: "sender" };
  }

  return null;
}

function normalize(s: string) {
  return s.trim().toLowerCase().replace(/^@/, "");
}
