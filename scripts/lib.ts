import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

export const ROOT = resolve(import.meta.dirname, "..");
const DEV_VARS = resolve(ROOT, ".dev.vars");
const WRANGLER = resolve(ROOT, "wrangler.jsonc");
export const PLACEHOLDER_D1 = "00000000-0000-0000-0000-000000000000";

/** Creates .dev.vars from the example if it doesn't exist yet. */
export function ensureDevVars() {
  if (!existsSync(DEV_VARS)) copyFileSync(resolve(ROOT, ".dev.vars.example"), DEV_VARS);
}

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
    const line = `${key}=${value.replace(/[\r\n]/g, "")}`;
    const re = new RegExp(`^${key}=.*$`, "m");
    text = re.test(text) ? text.replace(re, () => line) : `${text.trimEnd()}\n${line}\n`;
  }
  writeFileSync(DEV_VARS, text);
}

interface WranglerConfig {
  vars?: Record<string, string>;
  d1_databases?: { database_id: string }[];
}

/** Parses JSONC as written in wrangler.jsonc: full-line comments and trailing commas. */
export function parseJsonc<T>(text: string): T {
  return JSON.parse(text.replace(/^\s*\/\/.*$/gm, "").replace(/,(\s*[}\]])/g, "$1"));
}

export function wranglerConfig(): WranglerConfig {
  return parseJsonc(readFileSync(WRANGLER, "utf8"));
}

export function wranglerVars(): Record<string, string> {
  return wranglerConfig().vars ?? {};
}

/** Sets a string value in wrangler.jsonc by key, keeping comments and layout. */
export function setWranglerValue(key: string, value: string) {
  const text = readFileSync(WRANGLER, "utf8");
  const re = new RegExp(`("${key}"\\s*:\\s*)"[^"]*"`);
  if (!re.test(text)) throw new Error(`"${key}" not found in wrangler.jsonc`);
  writeFileSync(
    WRANGLER,
    text.replace(re, (_, head: string) => `${head}${JSON.stringify(value)}`),
  );
}

/** Runs a command and collects its output. Never throws. */
export function run(cmd: string, args: string[], opts: { input?: string } = {}): Promise<{ ok: boolean; output: string }> {
  return new Promise((done) => {
    const child = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, FORCE_COLOR: "0", CI: "1" } });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.on("error", (e) => done({ ok: false, output: `${output}${e.message}` }));
    child.on("close", (code) => done({ ok: code === 0, output: output.replace(/\x1b\[[0-9;]*m/g, "").trim() }));
    child.stdin.end(opts.input ?? "");
  });
}

export function requireVars(vars: Record<string, string>, ...keys: string[]) {
  const missing = keys.filter((k) => !vars[k]);
  if (missing.length) fail(`Set ${missing.join(", ")} in .dev.vars first.`);
}

export function wrangler(args: string[], input?: string): string {
  return execFileSync("npx", ["wrangler", ...args], {
    cwd: ROOT,
    input,
    encoding: "utf8",
    stdio: [input ? "pipe" : "inherit", "pipe", "inherit"],
  });
}

export function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

export const ok = (message: string) => console.log(`✓ ${message}`);
