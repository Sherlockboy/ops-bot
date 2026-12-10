import type { Env } from "./env";
import { getKbItem, recentKbItems, searchKb } from "./lib/kb";
import { handleMcp, type McpTool } from "./lib/mcp-server";

/** Read-only knowledge base tools, served at /mcp for agents and /ask. */
export function kbMcp(request: Request, env: Env): Promise<Response> {
  const tools: McpTool[] = [
    {
      name: "search_kb",
      description:
        "Semantic search over the knowledge base: notes, saved answers and past investigation reports. Returns the best-matching passages with their item ids.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "What to look for, in natural language." },
          namespace: { type: "string", description: "Client slug, or 'personal'. Omit to search everything." },
          type: { type: "string", enum: ["note", "link", "answer", "report"] },
          limit: { type: "integer", minimum: 1, maximum: 20, default: 5 },
        },
        required: ["query"],
      },
      handler: async (args) => {
        const hits = await searchKb(env, String(args.query), {
          namespace: args.namespace as string | undefined,
          type: args.type as string | undefined,
          limit: args.limit as number | undefined,
        });
        if (!hits.length) return "No matches.";
        return hits
          .map(
            (h) =>
              `[item ${h.itemId} · ${h.namespace} · ${h.type} · score ${h.score.toFixed(2)}]${h.title ? ` ${h.title}` : ""}${h.sourceUrl ? `\n${h.sourceUrl}` : ""}\n${h.text}`,
          )
          .join("\n\n---\n\n");
      },
    },
    {
      name: "get_item",
      description: "Full text of one knowledge base item by id.",
      inputSchema: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] },
      handler: async (args) => {
        const item = await getKbItem(env, Number(args.id));
        if (!item) return "Not found.";
        return `# ${item.title ?? `Item ${item.id}`}\n\nNamespace: ${item.namespace} · Type: ${item.type} · Saved: ${new Date(item.created_at).toISOString().slice(0, 10)}${item.source_url ? `\nSource: ${item.source_url}` : ""}\n\n${item.body}`;
      },
    },
    {
      name: "list_recent",
      description: "Most recent knowledge base items for a client namespace.",
      inputSchema: {
        type: "object",
        properties: {
          namespace: { type: "string" },
          type: { type: "string", enum: ["note", "link", "answer", "report"] },
          limit: { type: "integer", minimum: 1, maximum: 50, default: 10 },
        },
        required: ["namespace"],
      },
      handler: async (args) => {
        const items = await recentKbItems(env, String(args.namespace), args.type as string | undefined, Number(args.limit ?? 10));
        if (!items.length) return "No items.";
        return items
          .map(
            (i) =>
              `[item ${i.id} · ${i.type} · ${new Date(i.created_at).toISOString().slice(0, 10)}] ${i.title ?? i.body.slice(0, 80)}`,
          )
          .join("\n");
      },
    },
  ];

  return handleMcp(request, { name: "ops-bot-kb", version: "1.0.0", secret: env.KB_MCP_SECRET, tools });
}
