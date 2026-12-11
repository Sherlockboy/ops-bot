// Settings saved from the web setup live in D1. Secrets are encrypted with AES-GCM using a key
// derived from APP_SECRET. withSettings() overlays them on the Worker's env, so the rest of the
// code reads env.X whether a value came from the web setup or from Worker secrets (CLI setup).
import type { Env } from "../env";

/** Encrypted at rest. */
export const SECRET_KEYS = [
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_WEBHOOK_SECRET",
  "ANTHROPIC_API_KEY",
  "KB_MCP_SECRET",
  "LINEAR_API_KEY",
  "SENTRY_TOKEN",
  "GITHUB_TOKEN",
  "GITLAB_TOKEN",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_REFRESH_TOKEN",
] as const;

/** Stored as plain text. */
export const PLAIN_KEYS = [
  "OWNER_TELEGRAM_ID",
  "AGENT_ID",
  "ENVIRONMENT_ID",
  "VAULT_ID",
  "GITLAB_HOST",
  "GOOGLE_CLIENT_ID",
  "PUBLIC_URL",
  "AGENT_STATE",
  "CLAIM_TOKEN_HASH",
  "CLAIM_EXPIRES",
] as const;

export type SettingKey = (typeof SECRET_KEYS)[number] | (typeof PLAIN_KEYS)[number];

const enc = new TextEncoder();
const dec = new TextDecoder();
const isSecret = (key: string) => (SECRET_KEYS as readonly string[]).includes(key);

function b64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function unb64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

export async function encryptionKey(appSecret: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(appSecret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("ops-bot"), info: enc.encode("settings-v1") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encrypt(key: CryptoKey, plaintext: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plaintext)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return `v1:${b64(out)}`;
}

export async function decrypt(key: CryptoKey, value: string): Promise<string> {
  if (!value.startsWith("v1:")) throw new Error("Unknown encrypted value format");
  const data = unb64(value.slice(3));
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: data.slice(0, 12) }, key, data.slice(12));
  return dec.decode(pt);
}

// Per-isolate cache, so most requests don't read and decrypt settings again.
let cache: { at: number; values: Record<string, string> } | null = null;
const CACHE_MS = 5_000;

/** Reads every setting, decrypting secrets. Secrets that can't be decrypted (APP_SECRET changed) are skipped. */
export async function readSettings(env: Pick<Env, "DB" | "APP_SECRET">): Promise<Record<string, string>> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.values;
  const { results } = await env.DB.prepare("SELECT key, value, encrypted FROM settings").all<{
    key: string;
    value: string;
    encrypted: number;
  }>();
  const key = env.APP_SECRET ? await encryptionKey(env.APP_SECRET) : null;
  const values: Record<string, string> = {};
  for (const row of results) {
    if (!row.encrypted) values[row.key] = row.value;
    else if (key) values[row.key] = await decrypt(key, row.value).catch(() => "");
  }
  cache = { at: Date.now(), values };
  return values;
}

/** Saves settings. An empty string deletes the key. Secrets need APP_SECRET. */
export async function writeSettings(env: Pick<Env, "DB" | "APP_SECRET">, updates: Partial<Record<SettingKey, string>>) {
  const entries = Object.entries(updates) as [SettingKey, string][];
  if (entries.some(([k, v]) => isSecret(k) && v) && !env.APP_SECRET) {
    throw new Error("APP_SECRET is not set, so secrets can't be saved from the web. Use `npm run setup` instead.");
  }
  const key = env.APP_SECRET ? await encryptionKey(env.APP_SECRET) : null;
  const now = Date.now();
  const statements = await Promise.all(
    entries.map(async ([k, v]) => {
      if (!v) return env.DB.prepare("DELETE FROM settings WHERE key = ?").bind(k);
      const secret = isSecret(k);
      const stored = secret ? await encrypt(key!, v) : v;
      return env.DB.prepare(
        "INSERT INTO settings (key, value, encrypted, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, encrypted = excluded.encrypted, updated_at = excluded.updated_at",
      ).bind(k, stored, secret ? 1 : 0, now);
    }),
  );
  if (statements.length) await env.DB.batch(statements);
  cache = null;
}

/**
 * The Worker's env with saved settings on top. Settings from the web setup win over Worker secrets,
 * so the newest value is used whichever way it was entered.
 */
export async function withSettings(env: Env): Promise<Env> {
  const values = await readSettings(env).catch(() => ({}) as Record<string, string>);
  if (!Object.keys(values).length) return env;
  const merged: Record<string, unknown> = { ...env };
  for (const [k, v] of Object.entries(values)) if (v) merged[k] = v;
  return merged as unknown as Env;
}

/** True once the bot has a token, an owner and a Claude key: the minimum for it to work. */
export function isConfigured(env: Env): boolean {
  return Boolean(env.TELEGRAM_BOT_TOKEN && env.OWNER_TELEGRAM_ID && env.ANTHROPIC_API_KEY && env.TELEGRAM_WEBHOOK_SECRET);
}
