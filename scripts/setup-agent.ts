// Creates or updates the Managed Agents pieces the bot uses:
// environment, vault + credentials, the investigation-report skill, and the investigator agent.
// Safe to re-run: ids are kept in .agent-state.json and written to .dev.vars.
import Anthropic, { toFile } from "@anthropic-ai/sdk";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { enabledMcpServers } from "../src/lib/mcp-servers";
import { ok, readVars, requireVars, ROOT, wranglerVars, writeVars } from "./lib";

const STATE_FILE = resolve(ROOT, ".agent-state.json");
const SKILL_DIR = resolve(ROOT, "agents/investigator/skills/investigation-report");
const MODEL = process.env.INVESTIGATOR_MODEL ?? "claude-sonnet-5-5";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

interface SetupState {
  environmentId?: string;
  vaultId?: string;
  skillId?: string;
  agentId?: string;
  credentials: Record<string, string>; // credential key -> id
}

const vars = { ...wranglerVars(), ...readVars() };
requireVars(vars, "ANTHROPIC_API_KEY", "PUBLIC_URL", "KB_MCP_SECRET");
const state: SetupState = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : { credentials: {} };
const save = () => writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
const api = new Anthropic({ apiKey: vars.ANTHROPIC_API_KEY });
const servers = enabledMcpServers(vars, vars.PUBLIC_URL!);
const gitlabHost = vars.GITLAB_TOKEN ? (vars.GITLAB_HOST ?? "gitlab.com") : undefined;

// 1. Environment: limited network. MCP servers are allowed; GitLab only if configured.
const config = {
  type: "cloud" as const,
  networking: {
    type: "limited" as const,
    allowed_hosts: gitlabHost ? [gitlabHost] : [],
    allow_mcp_servers: true,
    allow_package_managers: false,
  },
};
if (state.environmentId) {
  await api.beta.environments.update(state.environmentId, { config });
} else {
  state.environmentId = (await api.beta.environments.create({ name: "ops-bot", config })).id;
}
save();
ok(`Environment ${state.environmentId}`);

// 2. Vault with one credential per enabled MCP server (+ GitLab token for the sandbox).
if (!state.vaultId) state.vaultId = (await api.beta.vaults.create({ display_name: "ops-bot" })).id;
save();

async function googleAccessToken() {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: vars.GOOGLE_CLIENT_ID!,
      client_secret: vars.GOOGLE_CLIENT_SECRET!,
      refresh_token: vars.GOOGLE_REFRESH_TOKEN!,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`Google token refresh failed: ${await res.text()}`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  return { token: data.access_token, expiresAt: new Date(Date.now() + data.expires_in * 1000).toISOString() };
}

for (const server of servers) {
  const existing = state.credentials[server.name];
  if (server.auth.type === "bearer") {
    const token = vars[server.auth.secret]!;
    if (existing) {
      await api.beta.vaults.credentials.update(existing, { vault_id: state.vaultId, auth: { type: "static_bearer", token } });
    } else {
      const cred = await api.beta.vaults.credentials.create(state.vaultId, {
        display_name: server.name,
        auth: { type: "static_bearer", mcp_server_url: server.url, token },
      });
      state.credentials[server.name] = cred.id;
    }
  } else {
    // Google: the API refreshes the access token itself using the refresh token.
    const { token, expiresAt } = await googleAccessToken();
    if (existing) {
      await api.beta.vaults.credentials.update(existing, {
        vault_id: state.vaultId,
        auth: { type: "mcp_oauth", access_token: token, expires_at: expiresAt },
      });
    } else {
      const cred = await api.beta.vaults.credentials.create(state.vaultId, {
        display_name: server.name,
        auth: {
          type: "mcp_oauth",
          mcp_server_url: server.url,
          access_token: token,
          expires_at: expiresAt,
          refresh: {
            token_endpoint: GOOGLE_TOKEN_URL,
            client_id: vars.GOOGLE_CLIENT_ID!,
            refresh_token: vars.GOOGLE_REFRESH_TOKEN!,
            token_endpoint_auth: { type: "client_secret_post", client_secret: vars.GOOGLE_CLIENT_SECRET! },
          },
        },
      });
      state.credentials[server.name] = cred.id;
    }
  }
  save();
  ok(`Credential: ${server.name}`);
}

if (gitlabHost) {
  const networking = { type: "limited" as const, allowed_hosts: [gitlabHost] };
  const existing = state.credentials.gitlab_env;
  if (existing) {
    await api.beta.vaults.credentials.update(existing, {
      vault_id: state.vaultId,
      auth: { type: "environment_variable", secret_value: vars.GITLAB_TOKEN!, networking },
    });
  } else {
    const cred = await api.beta.vaults.credentials.create(state.vaultId, {
      display_name: "GitLab token (sandbox)",
      auth: {
        type: "environment_variable",
        secret_name: "GITLAB_TOKEN",
        secret_value: vars.GITLAB_TOKEN!,
        networking,
        injection_location: { header: true },
      },
    });
    state.credentials.gitlab_env = cred.id;
  }
  save();
  ok("Credential: GITLAB_TOKEN");
}
ok(`Vault ${state.vaultId}`);

// 3. Skill: the report template the agent follows.
function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listFiles(join(dir, e.name)) : [join(dir, e.name)],
  );
}
const skillFiles = await Promise.all(
  listFiles(SKILL_DIR).map((f) => toFile(readFileSync(f), `investigation-report/${relative(SKILL_DIR, f)}`)),
);
if (state.skillId) {
  await api.beta.skills.versions.create(state.skillId, { files: skillFiles });
} else {
  state.skillId = (await api.beta.skills.create({ display_name: "investigation-report", files: skillFiles })).id;
}
save();
ok(`Skill ${state.skillId}`);

// 4. Agent.
const alwaysAllow = { permission_policy: { type: "always_allow" as const } };
const agentConfig = {
  name: "ops-bot investigator",
  model: MODEL,
  system: readFileSync(resolve(ROOT, "agents/investigator/system.md"), "utf8"),
  mcp_servers: servers.map((s) => ({ type: "url" as const, name: s.name, url: s.url })),
  tools: [
    {
      type: "agent_toolset_20260401" as const,
      default_config: { enabled: true, ...alwaysAllow },
      configs: [{ name: "web_search" as const, enabled: false }],
    },
    ...servers.map((s) => ({ type: "mcp_toolset" as const, mcp_server_name: s.name, default_config: alwaysAllow })),
  ],
  skills: [{ type: "custom" as const, skill_id: state.skillId! }],
};
if (state.agentId) {
  const current = await api.beta.agents.retrieve(state.agentId);
  await api.beta.agents.update(state.agentId, { ...agentConfig, version: current.version });
} else {
  state.agentId = (await api.beta.agents.create(agentConfig)).id;
}
save();
ok(`Agent ${state.agentId} (${MODEL}) with MCP servers: ${servers.map((s) => s.name).join(", ") || "none"}`);

writeVars({ AGENT_ID: state.agentId!, ENVIRONMENT_ID: state.environmentId!, VAULT_ID: state.vaultId! });
ok("Wrote AGENT_ID, ENVIRONMENT_ID and VAULT_ID to .dev.vars. Run `npm run secrets:push` next.");
