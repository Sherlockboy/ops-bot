import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

export const ROOT = resolve(import.meta.dirname, "..");
const DEV_VARS = resolve(ROOT, ".dev.vars");

/** Reads .dev.vars (KEY=value lines, # comments). */
export function readVars(): Record<string, string> {
  if (!existsSync(DEV_VARS)) fail("Missing .dev.vars. Copy .dev.vars.example to .dev.vars and fill it in.");
  const vars: Record<string, string> = {};
  for (const line of readFileSync(DEV_VARS, "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    const value = m[2]!.replace(/\s+#.*$/, "").replace(/^(['"])(.*)\1$/, "$2");
    if (value) vars[m[1]!] = value;
  }
  return vars;
}

/** Sets keys in .dev.vars, keeping comments and order. */
export function writeVars(updates: Record<string, string>) {
  let text = readFileSync(DEV_VARS, "utf8");
  for (const [key, value] of Object.entries(updates)) {
    const re = new RegExp(`^${key}=.*$`, "m");
    text = re.test(text) ? text.replace(re, `${key}=${value}`) : `${text.trimEnd()}\n${key}=${value}\n`;
  }
  writeFileSync(DEV_VARS, text);
}

/** Reads `vars` from wrangler.jsonc (comments stripped). */
export function wranglerVars(): Record<string, string> {
  const text = readFileSync(resolve(ROOT, "wrangler.jsonc"), "utf8").replace(/^\s*\/\/.*$/gm, "");
  return JSON.parse(text).vars ?? {};
}

export function requireVars(vars: Record<string, string>, ...keys: string[]) {
  const missing = keys.filter((k) => !vars[k]);
  if (missing.length) fail(`Set ${missing.join(", ")} in .dev.vars first.`);
}

export function wrangler(args: string[], input?: string): string {
  return execFileSync("npx", ["wrangler", ...args], { cwd: ROOT, input, encoding: "utf8", stdio: [input ? "pipe" : "inherit", "pipe", "inherit"] });
}

export function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

export const ok = (message: string) => console.log(`✓ ${message}`);
