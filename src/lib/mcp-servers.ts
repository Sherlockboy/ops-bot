import servers from "../../config/mcp-servers.json";

export interface McpServerConfig {
  name: string;
  url: string;
  auth: { type: "bearer"; secret: string } | { type: "google" };
}

type Secrets = Record<string, string | undefined>;

const GOOGLE_KEYS = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"];

/**
 * MCP servers from config/mcp-servers.json that have credentials set.
 * A server whose secret is empty is skipped, so integrations are opt-in.
 */
export function enabledMcpServers(secrets: Secrets, publicUrl: string): McpServerConfig[] {
  return (servers as McpServerConfig[])
    .filter((s) =>
      s.auth.type === "google" ? GOOGLE_KEYS.every((k) => secrets[k]) : Boolean(secrets[s.auth.secret]),
    )
    .map((s) => ({ ...s, url: s.url.replace("{PUBLIC_URL}", publicUrl.replace(/\/$/, "")) }));
}
