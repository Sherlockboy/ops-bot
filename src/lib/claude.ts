import Anthropic from "@anthropic-ai/sdk";
import type { Env } from "../env";
import type { Client } from "./db";
import { googleAccessToken } from "./google";
import { enabledMcpServers } from "./mcp-servers";
import { estimateCost } from "./pricing";

export const MANAGED_AGENTS_BETA = "managed-agents-2026-04-01";
const MCP_CLIENT_BETA = "mcp-client-2025-11-20";

export function anthropic(env: Env) {
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
}

export function clientBrief(client: Client): string {
  const lines = [
    `Client: ${client.name} (slug: ${client.slug})`,
    client.linear_teams.length && `Linear teams: ${client.linear_teams.join(", ")}`,
    client.sentry.length && `Sentry projects: ${client.sentry.join(", ")}`,
    client.repos.length && `Repositories: ${client.repos.join(", ")}`,
    client.drive_folder && `Google Drive folder id: ${client.drive_folder}`,
    `Knowledge base namespace: ${client.slug}`,
    client.context && `\nContext:\n${client.context}`,
  ];
  return lines.filter(Boolean).join("\n");
}

const ASK_SYSTEM = `You answer engineering questions for a software lead, who forwards the answer to a CEO or another developer.
Use the tools to check facts in the knowledge base, issue trackers, error monitoring, code and documents before answering.
Rules:
- Answer in at most 250 words, plain language, no headings.
- Every factual claim must come from a tool result. Say so plainly when you couldn't find something.
- End with a "Sources:" line listing ticket ids, file paths or links you used.
- You have read-only access. Never suggest you changed anything.`;

/** One Messages API call with the MCP connector. Claude calls the MCP tools during the request. */
export async function askQuestion(
  env: Env,
  question: string,
  client: Client | null,
): Promise<{ answer: string; costUsd: number }> {
  const servers = enabledMcpServers(env as unknown as Record<string, string>, env.PUBLIC_URL);
  const mcpServers = await Promise.all(
    servers.map(async (s) => ({
      type: "url" as const,
      name: s.name,
      url: s.url,
      authorization_token:
        s.auth.type === "google" ? await googleAccessToken(env) : (env as unknown as Record<string, string>)[s.auth.secret],
    })),
  );

  const scope = client
    ? `Scope the answer to this client:\n${clientBrief(client)}`
    : "No client was selected; search across all clients.";

  const response = await anthropic(env).beta.messages.create({
    model: env.MODEL_ASK,
    max_tokens: 2000,
    system: [{ type: "text", text: ASK_SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: `${scope}\n\n<question>\n${question}\n</question>` }],
    mcp_servers: mcpServers,
    tools: mcpServers.map((s) => ({ type: "mcp_toolset" as const, mcp_server_name: s.name })),
    betas: [MCP_CLIENT_BETA],
  });

  const answer = response.content
    .flatMap((b) => (b.type === "text" ? [b.text] : []))
    .join("\n")
    .trim();
  return { answer: answer || "No answer.", costUsd: estimateCost(env.MODEL_ASK, response.usage) };
}

/** Turns a screenshot into text a bug report can use. */
export async function describeImage(
  env: Env,
  data: string,
  mediaType: "image/jpeg" | "image/png" | "image/gif" | "image/webp",
): Promise<{ text: string; costUsd: number }> {
  const response = await anthropic(env).messages.create({
    model: env.MODEL_FAST,
    max_tokens: 600,
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data } },
          {
            type: "text",
            text: "This screenshot is part of a bug report. Transcribe any error messages, URLs, IDs and visible values exactly, then describe the UI state in one or two sentences. No preamble.",
          },
        ],
      },
    ],
  });
  const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");
  return { text, costUsd: estimateCost(env.MODEL_FAST, response.usage) };
}
