// Cloudflare steps for the setup wizard, run through the Wrangler CLI.
import { PLACEHOLDER_D1, run, setWranglerValue, wranglerConfig } from "../lib";

const DB = "ops-bot";
const BUCKET = "ops-bot-files";
const QUEUE = "ops-bot-jobs";
const INDEX = "ops-bot-kb";

export interface StepLog {
  ok: boolean;
  log: string;
}

const wrangler = (...args: string[]) => run("npx", ["wrangler", ...args]);

/** Returns the Cloudflare account email if Wrangler is logged in. */
export async function whoami(): Promise<{ ok: boolean; account?: string; output: string }> {
  const r = await wrangler("whoami");
  const email = /associated with the email (\S+?)\.?$/m.exec(r.output)?.[1];
  const loggedIn = r.ok && !/not authenticated/i.test(r.output);
  return { ok: loggedIn, account: email ?? (loggedIn ? "logged in" : undefined), output: r.output };
}

export function d1Configured(): boolean {
  const id = wranglerConfig().d1_databases?.[0]?.database_id;
  return Boolean(id && id !== PLACEHOLDER_D1);
}

/** Treats "already exists" as success, so the step can be re-run safely. */
async function ensure(label: string, args: string[]): Promise<{ ok: boolean; line: string; output: string }> {
  const r = await wrangler(...args);
  const exists = /already exists|already taken|duplicate/i.test(r.output);
  return {
    ok: r.ok || exists,
    line: `${r.ok ? "✓" : exists ? "✓" : "✗"} ${label}${exists ? " (already exists)" : ""}`,
    output: r.output,
  };
}

async function d1Id(): Promise<string | undefined> {
  const r = await wrangler("d1", "list", "--json");
  if (!r.ok) return undefined;
  try {
    const list = JSON.parse(r.output.slice(r.output.indexOf("["))) as { name: string; uuid: string }[];
    return list.find((d) => d.name === DB)?.uuid;
  } catch {
    return undefined;
  }
}

/** Creates every Cloudflare resource the bot needs and applies the D1 migrations. */
export async function createResources(): Promise<StepLog> {
  const lines: string[] = [];
  const steps: [string, string[]][] = [
    ["D1 database", ["d1", "create", DB]],
    ["R2 bucket", ["r2", "bucket", "create", BUCKET]],
    ["Queue", ["queues", "create", QUEUE]],
    ["Vectorize index", ["vectorize", "create", INDEX, "--dimensions=768", "--metric=cosine"]],
    ["Index on namespace", ["vectorize", "create-metadata-index", INDEX, "--property-name=namespace", "--type=string"]],
    ["Index on type", ["vectorize", "create-metadata-index", INDEX, "--property-name=type", "--type=string"]],
  ];
  for (const [label, args] of steps) {
    const r = await ensure(label, args);
    lines.push(r.line);
    if (!r.ok) return { ok: false, log: `${lines.join("\n")}\n\n${r.output}` };
  }

  const id = await d1Id();
  if (!id) return { ok: false, log: `${lines.join("\n")}\n✗ Couldn't read the D1 database id` };
  setWranglerValue("database_id", id);
  lines.push(`✓ Wrote database_id to wrangler.jsonc`);

  const migrate = await wrangler("d1", "migrations", "apply", DB, "--remote");
  lines.push(`${migrate.ok ? "✓" : "✗"} Database tables`);
  return { ok: migrate.ok, log: migrate.ok ? lines.join("\n") : `${lines.join("\n")}\n\n${migrate.output}` };
}

/** Deploys the Worker and stores its URL as PUBLIC_URL. */
export async function deploy(): Promise<StepLog & { url?: string }> {
  const r = await wrangler("deploy");
  const url = /https:\/\/[a-z0-9.-]+\.workers\.dev/i.exec(r.output)?.[0];
  if (r.ok && url) setWranglerValue("PUBLIC_URL", url);
  return { ok: r.ok, url, log: r.ok ? `✓ Deployed${url ? ` to ${url}` : ""}` : r.output };
}

/** Runs one of the package scripts (agent setup, secrets, webhook). */
export async function npmScript(name: "agent:setup" | "secrets:push" | "webhook:set"): Promise<StepLog> {
  const r = await run("npm", ["run", "--silent", name]);
  return { ok: r.ok, log: r.output };
}
