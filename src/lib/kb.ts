import type { Env } from "../env";

export const EMBEDDING_MODEL = "@cf/baai/bge-base-en-v1.5"; // 768 dimensions

export interface KbItem {
  id: number;
  namespace: string;
  type: "note" | "link" | "answer" | "report";
  title: string | null;
  body: string;
  source_url: string | null;
  created_at: number;
}

export interface KbHit {
  itemId: number;
  namespace: string;
  type: string;
  title: string | null;
  sourceUrl: string | null;
  text: string;
  score: number;
}

/** Splits text into ~maxChars chunks on paragraph boundaries, with a small overlap. */
export function chunk(text: string, maxChars = 1800, overlap = 200): string[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  let fresh = false; // current holds text not yet in any chunk
  for (const p of paragraphs) {
    if (p.length > maxChars) {
      if (fresh) chunks.push(current);
      for (let i = 0; i < p.length; i += maxChars - overlap) chunks.push(p.slice(i, i + maxChars));
      current = "";
      fresh = false;
      continue;
    }
    if (current && current.length + p.length + 2 > maxChars) {
      if (fresh) chunks.push(current);
      current = current.slice(-overlap);
    }
    current = current ? `${current}\n\n${p}` : p;
    fresh = true;
  }
  if (fresh) chunks.push(current);
  return chunks;
}

async function embed(env: Env, texts: string[]): Promise<number[][]> {
  const out = (await env.AI.run(EMBEDDING_MODEL, { text: texts })) as { data: number[][] };
  return out.data;
}

export async function addKbItem(
  env: Env,
  item: Pick<KbItem, "namespace" | "type" | "title" | "body" | "source_url">,
): Promise<number> {
  const row = await env.DB.prepare(
    "INSERT INTO kb_items (namespace, type, title, body, source_url, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(item.namespace, item.type, item.title, item.body, item.source_url, Date.now())
    .first<{ id: number }>();
  await env.JOBS.send({ type: "index", itemId: row!.id });
  return row!.id;
}

/** Embeds an item's chunks into Vectorize. Runs from the queue. */
export async function indexKbItem(env: Env, itemId: number) {
  const item = await env.DB.prepare("SELECT * FROM kb_items WHERE id = ?").bind(itemId).first<KbItem>();
  if (!item) return;
  const text = item.title ? `${item.title}\n\n${item.body}` : item.body;
  const parts = chunk(text);
  const vectors = await embed(env, parts);
  const ids = parts.map((_, i) => `kb-${item.id}-${i}`);

  await env.VECTORS.upsert(
    vectors.map((values, i) => ({
      id: ids[i]!,
      values,
      metadata: { namespace: item.namespace, type: item.type, item_id: item.id },
    })),
  );
  await env.DB.batch([
    env.DB.prepare("DELETE FROM kb_chunks WHERE item_id = ?").bind(item.id),
    ...parts.map((text, i) =>
      env.DB.prepare("INSERT INTO kb_chunks (id, item_id, seq, text) VALUES (?, ?, ?, ?)").bind(ids[i], item.id, i, text),
    ),
  ]);
}

export async function searchKb(
  env: Env,
  query: string,
  opts: { namespace?: string; type?: string; limit?: number } = {},
): Promise<KbHit[]> {
  const [vector] = await embed(env, [query]);
  const limit = Math.min(opts.limit ?? 5, 20);
  // Filter by namespace and type in code rather than with Vectorize metadata indexes, which the
  // Deploy to Cloudflare button can't create. Over-fetch so filtering still leaves enough matches.
  const res = await env.VECTORS.query(vector!, { topK: opts.namespace || opts.type ? 50 : limit });
  if (!res.matches.length) return [];

  const ids = res.matches.map((m) => m.id);
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.text, i.id AS item_id, i.namespace, i.type, i.title, i.source_url
     FROM kb_chunks c JOIN kb_items i ON i.id = c.item_id
     WHERE c.id IN (${ids.map(() => "?").join(",")})`,
  )
    .bind(...ids)
    .all<{
      id: string;
      text: string;
      item_id: number;
      namespace: string;
      type: string;
      title: string | null;
      source_url: string | null;
    }>();

  const byId = new Map(results.map((r) => [r.id, r]));
  return res.matches.flatMap((m) => {
    const r = byId.get(m.id);
    return r
      ? [
          {
            itemId: r.item_id,
            namespace: r.namespace,
            type: r.type,
            title: r.title,
            sourceUrl: r.source_url,
            text: r.text,
            score: m.score,
          },
        ]
      : [];
  });
}

export async function getKbItem(env: Env, id: number): Promise<KbItem | null> {
  return env.DB.prepare("SELECT * FROM kb_items WHERE id = ?").bind(id).first<KbItem>();
}

export async function recentKbItems(env: Env, namespace: string, type?: string, limit = 10): Promise<KbItem[]> {
  const sql = type
    ? "SELECT * FROM kb_items WHERE namespace = ? AND type = ? ORDER BY created_at DESC LIMIT ?"
    : "SELECT * FROM kb_items WHERE namespace = ? ORDER BY created_at DESC LIMIT ?";
  const stmt = type ? env.DB.prepare(sql).bind(namespace, type, limit) : env.DB.prepare(sql).bind(namespace, limit);
  const { results } = await stmt.all<KbItem>();
  return results;
}

export async function listKbItems(
  env: Env,
  filter: { namespace?: string; type?: string; limit?: number } = {},
): Promise<KbItem[]> {
  const where: string[] = [];
  const args: unknown[] = [];
  if (filter.namespace) {
    where.push("namespace = ?");
    args.push(filter.namespace);
  }
  if (filter.type) {
    where.push("type = ?");
    args.push(filter.type);
  }
  const { results } = await env.DB.prepare(
    `SELECT * FROM kb_items ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT ?`,
  )
    .bind(...args, filter.limit ?? 100)
    .all<KbItem>();
  return results;
}

export async function kbNamespaces(env: Env): Promise<string[]> {
  const { results } = await env.DB.prepare("SELECT DISTINCT namespace FROM kb_items ORDER BY namespace").all<{
    namespace: string;
  }>();
  return results.map((r) => r.namespace);
}

/** Removes an item, its chunks and their vectors. */
export async function deleteKbItem(env: Env, id: number) {
  const { results } = await env.DB.prepare("SELECT id FROM kb_chunks WHERE item_id = ?").bind(id).all<{ id: string }>();
  if (results.length) await env.VECTORS.deleteByIds(results.map((r) => r.id));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM kb_chunks WHERE item_id = ?").bind(id),
    env.DB.prepare("DELETE FROM kb_items WHERE id = ?").bind(id),
  ]);
}
