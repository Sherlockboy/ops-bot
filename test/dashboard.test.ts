import { describe, expect, it } from "vitest";
import { parseJsonc } from "../scripts/lib";
import { parseList } from "../src/lib/text";
import { createSession, SESSION_TTL_MS, sessionSecret, signingKey, verifySession } from "../src/lib/session";
import { decrypt, encrypt, encryptionKey } from "../src/lib/settings";

describe("dashboard sessions", () => {
  it("accepts a fresh session", async () => {
    const key = await signingKey("secret-a");
    expect(await verifySession(key, await createSession(key))).toBe(true);
  });

  it("rejects a session signed with another key", async () => {
    const session = await createSession(await signingKey("secret-a"));
    expect(await verifySession(await signingKey("secret-b"), session)).toBe(false);
  });

  it("rejects tampered and malformed values", async () => {
    const key = await signingKey("secret-a");
    const [exp, nonce, sig] = (await createSession(key)).split(".");
    expect(await verifySession(key, `${Number(exp) + 1000}.${nonce}.${sig}`)).toBe(false);
    expect(await verifySession(key, "garbage")).toBe(false);
    expect(await verifySession(key, undefined)).toBe(false);
  });

  it("expires", async () => {
    const key = await signingKey("secret-a");
    const now = Date.now();
    const session = await createSession(key, now);
    expect(await verifySession(key, session, now + SESSION_TTL_MS + 1)).toBe(false);
  });
});

describe("form helpers", () => {
  it("splits lists on commas and new lines", () => {
    expect(parseList("github:a/b, gitlab:c/d\n\n github:e/f ")).toEqual(["github:a/b", "gitlab:c/d", "github:e/f"]);
    expect(parseList(null)).toEqual([]);
  });

  it("parses wrangler.jsonc with comments and trailing commas", () => {
    const text = `{\n  // comment\n  "vars": { "A": "1", },\n  "list": [1, 2,],\n}`;
    expect(parseJsonc<{ vars: { A: string }; list: number[] }>(text)).toEqual({ vars: { A: "1" }, list: [1, 2] });
  });
});

describe("settings encryption", () => {
  it("round-trips and uses a fresh IV each time", async () => {
    const key = await encryptionKey("a long app secret for tests");
    const a = await encrypt(key, "lin_api_123");
    const b = await encrypt(key, "lin_api_123");
    expect(a).not.toBe(b);
    expect(a.startsWith("v1:")).toBe(true);
    expect(await decrypt(key, a)).toBe("lin_api_123");
  });

  it("can't be read with another APP_SECRET", async () => {
    const value = await encrypt(await encryptionKey("secret one"), "token");
    await expect(decrypt(await encryptionKey("secret two"), value)).rejects.toThrow();
  });

  it("signs sessions with APP_SECRET when set, else the webhook secret", () => {
    expect(sessionSecret({ APP_SECRET: "app", TELEGRAM_WEBHOOK_SECRET: "hook" })).toBe("app");
    expect(sessionSecret({ TELEGRAM_WEBHOOK_SECRET: "hook" })).toBe("hook");
    expect(sessionSecret({})).toBe("");
  });
});
