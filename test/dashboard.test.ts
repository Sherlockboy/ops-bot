import { describe, expect, it } from "vitest";
import { parseJsonc } from "../scripts/lib";
import { parseList } from "../src/admin/clients";
import { createSession, SESSION_TTL_MS, signingKey, verifySession } from "../src/lib/session";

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
