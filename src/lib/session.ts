// Dashboard login: one-time links from the bot, then a signed session cookie.
// Pure WebCrypto, so it runs in Workers and in Node tests.

const enc = new TextEncoder();

export const SESSION_COOKIE = "ops_session";
export const SESSION_TTL_MS = 7 * 24 * 3600_000;
export const LOGIN_TTL_MS = 10 * 60_000;

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomToken(bytes = 32): string {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256(text: string): Promise<string> {
  return b64url(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

/** The secret the session key is derived from: APP_SECRET when set (web setup), else the webhook secret (CLI setup). */
export function sessionSecret(env: { APP_SECRET?: string; TELEGRAM_WEBHOOK_SECRET?: string }): string {
  return env.APP_SECRET || env.TELEGRAM_WEBHOOK_SECRET || "";
}

/** Derives the cookie-signing key from an existing secret, so no new secret is needed. */
export async function signingKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    enc.encode(`ops-bot dashboard session\u0000${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function createSession(key: CryptoKey, now = Date.now()): Promise<string> {
  const payload = `${now + SESSION_TTL_MS}.${randomToken(12)}`;
  const sig = b64url(await crypto.subtle.sign("HMAC", key, enc.encode(payload)));
  return `${payload}.${sig}`;
}

export async function verifySession(key: CryptoKey, value: string | undefined, now = Date.now()): Promise<boolean> {
  if (!value) return false;
  const parts = value.split(".");
  if (parts.length !== 3) return false;
  const [exp, nonce, sig] = parts as [string, string, string];
  if (!(Number(exp) > now)) return false;
  const expected = b64url(await crypto.subtle.sign("HMAC", key, enc.encode(`${exp}.${nonce}`)));
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/** Creates a one-time login token and stores its hash. Returns the token. */
export async function issueLoginToken(db: D1Database, now = Date.now()): Promise<string> {
  const token = randomToken();
  await db.batch([
    db.prepare("DELETE FROM login_tokens WHERE expires_at < ?").bind(now),
    db.prepare("INSERT INTO login_tokens (token_hash, expires_at) VALUES (?, ?)").bind(await sha256(token), now + LOGIN_TTL_MS),
  ]);
  return token;
}

/** Uses up a login token. Returns true only once, and only before it expires. */
export async function consumeLoginToken(db: D1Database, token: string, now = Date.now()): Promise<boolean> {
  const row = await db
    .prepare("DELETE FROM login_tokens WHERE token_hash = ? RETURNING expires_at")
    .bind(await sha256(token))
    .first<{ expires_at: number }>();
  return Boolean(row && row.expires_at > now);
}
