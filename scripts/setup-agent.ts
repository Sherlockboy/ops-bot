// CLI version of the web setup's "Create agent" button. Reads .dev.vars, keeps ids in
// .agent-state.json and writes AGENT_ID, ENVIRONMENT_ID and VAULT_ID back to .dev.vars.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { syncAgent, type AgentState } from "../src/lib/agent-setup";
import { fail, ok, readVars, requireVars, ROOT, wranglerVars, writeVars } from "./lib";

const STATE_FILE = resolve(ROOT, ".agent-state.json");
const SKILL_DIR = resolve(ROOT, "agents/investigator/skills/investigation-report");

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listFiles(join(dir, e.name)) : [join(dir, e.name)],
  );
}

const vars = { ...wranglerVars(), ...readVars() };
requireVars(vars, "ANTHROPIC_API_KEY", "PUBLIC_URL", "KB_MCP_SECRET");
const previous: AgentState | undefined = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : undefined;

try {
  const state = await syncAgent({
    vars,
    publicUrl: vars.PUBLIC_URL!,
    system: readFileSync(resolve(ROOT, "agents/investigator/system.md"), "utf8"),
    skillFiles: listFiles(SKILL_DIR).map((f) => ({ path: relative(SKILL_DIR, f), content: readFileSync(f, "utf8") })),
    model: process.env.INVESTIGATOR_MODEL,
    state: previous,
    log: (line) => console.log(line),
  });
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  writeVars({ AGENT_ID: state.agentId!, ENVIRONMENT_ID: state.environmentId!, VAULT_ID: state.vaultId! });
  ok("Wrote AGENT_ID, ENVIRONMENT_ID and VAULT_ID to .dev.vars. Run `npm run secrets:push` next.");
} catch (e) {
  fail((e as Error).message);
}
