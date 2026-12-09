// Upserts clients from config/clients.json into D1. Topic ids are kept; run /client topics in Telegram afterwards.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fail, ok, ROOT, wrangler } from "./lib";

interface ClientConfig {
  slug: string;
  name: string;
  linear_teams?: string[];
  sentry?: string[];
  repos?: string[];
  drive_folder?: string;
  senders?: string[];
  context?: string;
}

const file = resolve(ROOT, "config/clients.json");
if (!existsSync(file)) fail("Missing config/clients.json. Copy config/clients.example.json and edit it.");
const clients = JSON.parse(readFileSync(file, "utf8")) as ClientConfig[];

const q = (v: unknown) => (v === undefined || v === null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const list = (v?: string[]) => q(JSON.stringify(v ?? []));

const sql = clients
  .map((c) => {
    if (!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(c.slug)) fail(`Invalid slug "${c.slug}"`);
    const cols = `name = excluded.name, linear_teams = excluded.linear_teams, sentry = excluded.sentry, repos = excluded.repos, drive_folder = excluded.drive_folder, senders = excluded.senders, context = excluded.context, active = 1`;
    return `INSERT INTO clients (slug, name, linear_teams, sentry, repos, drive_folder, senders, context, created_at)
VALUES (${q(c.slug)}, ${q(c.name)}, ${list(c.linear_teams)}, ${list(c.sentry)}, ${list(c.repos)}, ${q(c.drive_folder)}, ${list(c.senders)}, ${q(c.context ?? "")}, ${Date.now()})
ON CONFLICT(slug) DO UPDATE SET ${cols};`;
  })
  .join("\n");

const remote = !process.argv.includes("--local");
wrangler(["d1", "execute", "ops-bot", remote ? "--remote" : "--local", "--command", sql]);
ok(`Synced ${clients.length} clients. In Telegram, run /client topics to create their topics.`);
