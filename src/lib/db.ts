import type { Env } from "../env";

export interface Client {
  slug: string;
  name: string;
  topic_id: number | null;
  linear_teams: string[];
  sentry: string[];
  repos: string[];
  drive_folder: string | null;
  senders: string[];
  context: string;
}

export interface Case {
  id: number;
  client_slug: string;
  title: string | null;
  status: "open" | "investigating" | "reported" | "closed";
  created_at: number;
  updated_at: number;
}

export interface CaseItem {
  id: number;
  case_id: number;
  kind: "text" | "forward" | "voice" | "photo" | "file";
  text: string | null;
  r2_key: string | null;
  media_type: string | null;
  forward_from: string | null;
  created_at: number;
}

export interface Run {
  id: string;
  kind: "investigate" | "ask" | "ingest";
  client_slug: string | null;
  case_id: number | null;
  session_id: string | null;
  status: "starting" | "running" | "collecting" | "done" | "failed" | "deleted";
  chat_id: number | null;
  thread_id: number | null;
  status_message_id: number | null;
  report_r2_key: string | null;
  report_drive_id: string | null;
  cost_usd: number;
  error: string | null;
  started_at: number;
  ended_at: number | null;
  deleted_at: number | null;
}

const JSON_FIELDS = ["linear_teams", "sentry", "repos", "senders"] as const;
export const CLIENT_FIELDS = ["name", "topic_id", ...JSON_FIELDS, "drive_folder", "context"] as const;

const now = () => Date.now();

function toClient(row: Record<string, unknown>): Client {
  const c = { ...row } as Record<string, unknown>;
  for (const f of JSON_FIELDS) c[f] = JSON.parse((row[f] as string) || "[]");
  return c as unknown as Client;
}

export class Db {
  constructor(private db: D1Database) {}

  static from(env: Env) {
    return new Db(env.DB);
  }

  // Clients

  async clients(): Promise<Client[]> {
    const { results } = await this.db.prepare("SELECT * FROM clients WHERE active = 1 ORDER BY name").all();
    return results.map(toClient);
  }

  async client(slug: string): Promise<Client | null> {
    const row = await this.db.prepare("SELECT * FROM clients WHERE slug = ? AND active = 1").bind(slug).first();
    return row ? toClient(row) : null;
  }

  async addClient(slug: string, name: string, topicId: number | null) {
    await this.db
      .prepare("INSERT INTO clients (slug, name, topic_id, created_at) VALUES (?, ?, ?, ?)")
      .bind(slug, name, topicId, now())
      .run();
  }

  async setClientField(slug: string, field: (typeof CLIENT_FIELDS)[number], value: unknown) {
    const stored = (JSON_FIELDS as readonly string[]).includes(field) ? JSON.stringify(value) : value;
    await this.db.prepare(`UPDATE clients SET ${field} = ? WHERE slug = ?`).bind(stored, slug).run();
  }

  // Cases

  async openCase(clientSlug: string): Promise<Case | null> {
    return this.db
      .prepare("SELECT * FROM cases WHERE client_slug = ? AND status != 'closed' ORDER BY id DESC LIMIT 1")
      .bind(clientSlug)
      .first<Case>();
  }

  async getCase(id: number): Promise<Case | null> {
    return this.db.prepare("SELECT * FROM cases WHERE id = ?").bind(id).first<Case>();
  }

  async newCase(clientSlug: string, title: string | null): Promise<Case> {
    await this.db
      .prepare("UPDATE cases SET status = 'closed', updated_at = ? WHERE client_slug = ? AND status != 'closed'")
      .bind(now(), clientSlug)
      .run();
    const row = await this.db
      .prepare("INSERT INTO cases (client_slug, title, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING *")
      .bind(clientSlug, title, now(), now())
      .first<Case>();
    return row!;
  }

  async ensureOpenCase(clientSlug: string): Promise<Case> {
    return (await this.openCase(clientSlug)) ?? this.newCase(clientSlug, null);
  }

  async setCaseStatus(id: number, status: Case["status"]) {
    await this.db.prepare("UPDATE cases SET status = ?, updated_at = ? WHERE id = ?").bind(status, now(), id).run();
  }

  async recentCases(clientSlug: string, limit = 10): Promise<Case[]> {
    const { results } = await this.db
      .prepare("SELECT * FROM cases WHERE client_slug = ? ORDER BY id DESC LIMIT ?")
      .bind(clientSlug, limit)
      .all<Case>();
    return results;
  }

  async addItem(caseId: number, item: Omit<CaseItem, "id" | "case_id" | "created_at">): Promise<number> {
    const row = await this.db
      .prepare(
        "INSERT INTO case_items (case_id, kind, text, r2_key, media_type, forward_from, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id",
      )
      .bind(caseId, item.kind, item.text, item.r2_key, item.media_type, item.forward_from, now())
      .first<{ id: number }>();
    await this.db.prepare("UPDATE cases SET updated_at = ? WHERE id = ?").bind(now(), caseId).run();
    return row!.id;
  }

  async items(caseId: number): Promise<CaseItem[]> {
    const { results } = await this.db
      .prepare("SELECT * FROM case_items WHERE case_id = ? ORDER BY id")
      .bind(caseId)
      .all<CaseItem>();
    return results;
  }

  async purgeCase(id: number): Promise<string[]> {
    const { results } = await this.db
      .prepare("SELECT r2_key FROM case_items WHERE case_id = ? AND r2_key IS NOT NULL")
      .bind(id)
      .all<{ r2_key: string }>();
    await this.db.batch([
      this.db.prepare("DELETE FROM case_items WHERE case_id = ?").bind(id),
      this.db.prepare("UPDATE cases SET status = 'closed', updated_at = ? WHERE id = ?").bind(now(), id),
    ]);
    return results.map((r) => r.r2_key);
  }

  // Runs

  async createRun(run: Pick<Run, "id" | "kind" | "client_slug" | "case_id" | "chat_id" | "thread_id" | "status_message_id">) {
    await this.db
      .prepare(
        "INSERT INTO runs (id, kind, client_slug, case_id, chat_id, thread_id, status_message_id, status, started_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'starting', ?)",
      )
      .bind(run.id, run.kind, run.client_slug, run.case_id, run.chat_id, run.thread_id, run.status_message_id, now())
      .run();
  }

  async run(id: string): Promise<Run | null> {
    return this.db.prepare("SELECT * FROM runs WHERE id = ?").bind(id).first<Run>();
  }

  async updateRun(id: string, fields: Partial<Omit<Run, "id">>) {
    const keys = Object.keys(fields);
    if (!keys.length) return;
    const sql = `UPDATE runs SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`;
    await this.db
      .prepare(sql)
      .bind(...keys.map((k) => (fields as Record<string, unknown>)[k] ?? null), id)
      .run();
  }

  async activeRuns(): Promise<Run[]> {
    const { results } = await this.db
      .prepare(
        "SELECT * FROM runs WHERE kind = 'investigate' AND status IN ('starting', 'running', 'collecting') ORDER BY started_at",
      )
      .all<Run>();
    return results;
  }

  async activeRunForCase(caseId: number): Promise<Run | null> {
    return this.db
      .prepare("SELECT * FROM runs WHERE case_id = ? AND status IN ('starting', 'running', 'collecting') LIMIT 1")
      .bind(caseId)
      .first<Run>();
  }

  /** Records the cost of a small call (screenshot description) that has no run of its own. */
  async logCost(clientSlug: string | null, costUsd: number) {
    if (costUsd <= 0) return;
    await this.db
      .prepare(
        "INSERT INTO runs (id, kind, client_slug, status, cost_usd, started_at, ended_at) VALUES (?, 'ingest', ?, 'done', ?, ?, ?)",
      )
      .bind(crypto.randomUUID(), clientSlug, costUsd, now(), now())
      .run();
  }

  async spendSince(since: number): Promise<{ total: number; investigate: number; ask: number; ingest: number }> {
    const row = await this.db
      .prepare(
        `SELECT COALESCE(SUM(cost_usd), 0) AS total,
                COALESCE(SUM(CASE WHEN kind = 'investigate' THEN cost_usd END), 0) AS investigate,
                COALESCE(SUM(CASE WHEN kind = 'ask' THEN cost_usd END), 0) AS ask,
                COALESCE(SUM(CASE WHEN kind = 'ingest' THEN cost_usd END), 0) AS ingest
         FROM runs WHERE started_at >= ?`,
      )
      .bind(since)
      .first<{ total: number; investigate: number; ask: number; ingest: number }>();
    return row!;
  }

  // Dashboard queries

  async allClients(): Promise<(Client & { active: number })[]> {
    const { results } = await this.db.prepare("SELECT * FROM clients ORDER BY active DESC, name").all();
    return results.map((r) => ({ ...toClient(r), active: r.active as number }));
  }

  async clientAny(slug: string): Promise<(Client & { active: number }) | null> {
    const row = await this.db.prepare("SELECT * FROM clients WHERE slug = ?").bind(slug).first();
    return row ? { ...toClient(row), active: row.active as number } : null;
  }

  async setClientActive(slug: string, active: boolean) {
    await this.db
      .prepare("UPDATE clients SET active = ? WHERE slug = ?")
      .bind(active ? 1 : 0, slug)
      .run();
  }

  async listCases(filter: { client?: string; status?: string; limit?: number } = {}): Promise<(Case & { items: number })[]> {
    const where: string[] = [];
    const args: unknown[] = [];
    if (filter.client) {
      where.push("c.client_slug = ?");
      args.push(filter.client);
    }
    if (filter.status) {
      where.push("c.status = ?");
      args.push(filter.status);
    }
    const { results } = await this.db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM case_items i WHERE i.case_id = c.id) AS items
         FROM cases c ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
         ORDER BY c.updated_at DESC LIMIT ?`,
      )
      .bind(...args, filter.limit ?? 100)
      .all<Case & { items: number }>();
    return results;
  }

  async runsForCase(caseId: number): Promise<Run[]> {
    const { results } = await this.db
      .prepare("SELECT * FROM runs WHERE case_id = ? ORDER BY started_at DESC")
      .bind(caseId)
      .all<Run>();
    return results;
  }

  async recentRuns(filter: { kind?: string; limit?: number } = {}): Promise<Run[]> {
    const stmt = filter.kind
      ? this.db
          .prepare("SELECT * FROM runs WHERE kind = ? ORDER BY started_at DESC LIMIT ?")
          .bind(filter.kind, filter.limit ?? 100)
      : this.db.prepare("SELECT * FROM runs ORDER BY started_at DESC LIMIT ?").bind(filter.limit ?? 100);
    const { results } = await stmt.all<Run>();
    return results;
  }

  async counts(): Promise<{ clients: number; openCases: number; kbItems: number; reports: number }> {
    const row = await this.db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM clients WHERE active = 1) AS clients,
                (SELECT COUNT(*) FROM cases WHERE status != 'closed') AS openCases,
                (SELECT COUNT(*) FROM kb_items) AS kbItems,
                (SELECT COUNT(*) FROM runs WHERE kind = 'investigate' AND status = 'done') AS reports`,
      )
      .first<{ clients: number; openCases: number; kbItems: number; reports: number }>();
    return row!;
  }

  // Telegram updates

  /** Stores the update; returns false if it was already seen. */
  async saveUpdate(updateId: number, raw: string): Promise<boolean> {
    const res = await this.db
      .prepare("INSERT INTO updates (update_id, received_at, raw) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
      .bind(updateId, now(), raw)
      .run();
    return res.meta.changes > 0;
  }

  async getUpdate(updateId: number): Promise<string | null> {
    const row = await this.db.prepare("SELECT raw FROM updates WHERE update_id = ?").bind(updateId).first<{ raw: string }>();
    return row?.raw ?? null;
  }

  async pruneUpdates(olderThan: number) {
    await this.db.prepare("DELETE FROM updates WHERE received_at < ?").bind(olderThan).run();
  }
}
