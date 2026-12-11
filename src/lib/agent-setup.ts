// Creates or updates the Managed Agents pieces the bot uses: environment, vault + credentials,
// the investigation-report skill, and the investigator agent. Used by the web setup ("Create agent")
// and by `npm run agent:setup`. Safe to re-run: pass back the state it returned last time.
import Anthropic, { toFile } from "@anthropic-ai/sdk";
import { refreshGoogleToken } from "./google-oauth";
import { enabledMcpServers } from "./mcp-servers";

export interface AgentState {
  environmentId?: string;
  vaultId?: string;
  skillId?: string;
  agentId?: string;
  /** Credential key (MCP server name, or "gitlab_env") -> credential id. */
  credentials: Record<string, string>;
}

export interface AgentSetupInput {
  vars: Record<string, string | undefined>;
  publicUrl: string;
  system: string;
  skillFiles: { path: string; content: string }[];
  model?: string;
  state?: AgentState;
  log?: (line: string) => void;
}

export const DEFAULT_INVESTIGATOR_MODEL = "claude-sonnet-5-5";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

export async function syncAgent(input: AgentSetupInput): Promise<AgentState> {
  const { vars, publicUrl } = input;
  const log = input.log ?? (() => undefined);
  const state: AgentState = { credentials: {}, ...input.state };
  const api = new Anthropic({ apiKey: vars.ANTHROPIC_API_KEY });
  const servers = enabledMcpServers(vars, publicUrl);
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
  if (state.environmentId) await api.beta.environments.update(state.environmentId, { config });
  else state.environmentId = (await api.beta.environments.create({ name: "ops-bot", config })).id;
  log(`✓ Environment ${state.environmentId}`);

  // 2. Vault: one credential per enabled MCP server, plus the GitLab token for the sandbox.
  if (!state.vaultId) state.vaultId = (await api.beta.vaults.create({ display_name: "ops-bot" })).id;
  const vaultId = state.vaultId;

  for (const server of servers) {
    const existing = state.credentials[server.name];
    if (server.auth.type === "bearer") {
      const token = vars[server.auth.secret]!;
      if (existing) {
        await api.beta.vaults.credentials.update(existing, { vault_id: vaultId, auth: { type: "static_bearer", token } });
      } else {
        const cred = await api.beta.vaults.credentials.create(vaultId, {
          display_name: server.name,
          auth: { type: "static_bearer", mcp_server_url: server.url, token },
        });
        state.credentials[server.name] = cred.id;
      }
    } else {
      // Google: the platform refreshes the access token itself with the refresh token.
      const { accessToken, expiresAt } = await refreshGoogleToken({
        clientId: vars.GOOGLE_CLIENT_ID!,
        clientSecret: vars.GOOGLE_CLIENT_SECRET!,
        refreshToken: vars.GOOGLE_REFRESH_TOKEN!,
      });
      const expires_at = new Date(expiresAt).toISOString();
      if (existing) {
        await api.beta.vaults.credentials.update(existing, {
          vault_id: vaultId,
          auth: { type: "mcp_oauth", access_token: accessToken, expires_at },
        });
      } else {
        const cred = await api.beta.vaults.credentials.create(vaultId, {
          display_name: server.name,
          auth: {
            type: "mcp_oauth",
            mcp_server_url: server.url,
            access_token: accessToken,
            expires_at,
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
    log(`✓ Credential: ${server.name}`);
  }

  if (gitlabHost) {
    const networking = { type: "limited" as const, allowed_hosts: [gitlabHost] };
    const existing = state.credentials.gitlab_env;
    if (existing) {
      await api.beta.vaults.credentials.update(existing, {
        vault_id: vaultId,
        auth: { type: "environment_variable", secret_value: vars.GITLAB_TOKEN!, networking },
      });
    } else {
      const cred = await api.beta.vaults.credentials.create(vaultId, {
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
    log("✓ Credential: GITLAB_TOKEN");
  }

  // Remove credentials for integrations that were turned off.
  const wanted = new Set([...servers.map((s) => s.name), ...(gitlabHost ? ["gitlab_env"] : [])]);
  for (const [name, id] of Object.entries(state.credentials)) {
    if (wanted.has(name)) continue;
    await api.beta.vaults.credentials.delete(id, { vault_id: vaultId }).catch(() => undefined);
    delete state.credentials[name];
    log(`✓ Removed credential: ${name}`);
  }
  log(`✓ Vault ${vaultId}`);

  // 3. Skill: the report template the agent follows.
  const files = await Promise.all(
    input.skillFiles.map((f) => toFile(new TextEncoder().encode(f.content), `investigation-report/${f.path}`)),
  );
  if (state.skillId) await api.beta.skills.versions.create(state.skillId, { files });
  else state.skillId = (await api.beta.skills.create({ display_name: "investigation-report", files })).id;
  log(`✓ Skill ${state.skillId}`);

  // 4. Agent. Tools run without confirmation because every credential is read-only.
  const alwaysAllow = { permission_policy: { type: "always_allow" as const } };
  const model = input.model ?? DEFAULT_INVESTIGATOR_MODEL;
  const agentConfig = {
    name: "ops-bot investigator",
    model,
    system: input.system,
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
  log(`✓ Agent ${state.agentId} (${model}) with ${servers.map((s) => s.name).join(", ") || "no"} MCP servers`);
  return state;
}
