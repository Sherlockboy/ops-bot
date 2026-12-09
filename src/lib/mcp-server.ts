/**
 * A minimal, stateless MCP server over Streamable HTTP (JSON responses only).
 * It supports what tool-calling clients need: initialize, tools/list, tools/call, ping.
 */

import { safeEqual } from "./security";

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  handler: (args: Record<string, unknown>) => Promise<string>;
}

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];

export async function handleMcp(
  request: Request,
  opts: { name: string; version: string; secret: string; tools: McpTool[] },
): Promise<Response> {
  if (!safeEqual(request.headers.get("authorization"), `Bearer ${opts.secret}`)) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (request.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: { allow: "POST" } });
  }

  let body: JsonRpcRequest | JsonRpcRequest[];
  try {
    body = await request.json();
  } catch {
    return json(error(null, -32700, "Parse error"));
  }

  const batch = Array.isArray(body) ? body : [body];
  const responses = (await Promise.all(batch.map((msg) => dispatch(msg, opts)))).filter((r) => r !== null);

  if (!responses.length) return new Response(null, { status: 202 }); // notifications only
  return json(Array.isArray(body) ? responses : responses[0]);
}

async function dispatch(msg: JsonRpcRequest, opts: { name: string; version: string; tools: McpTool[] }) {
  const isNotification = msg.id === undefined;
  switch (msg.method) {
    case "initialize": {
      const requested = String(msg.params?.protocolVersion ?? "");
      return result(msg.id, {
        protocolVersion: SUPPORTED_VERSIONS.includes(requested) ? requested : SUPPORTED_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: opts.name, version: opts.version },
      });
    }
    case "ping":
      return result(msg.id, {});
    case "tools/list":
      return result(msg.id, {
        tools: opts.tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
      });
    case "tools/call": {
      const tool = opts.tools.find((t) => t.name === msg.params?.name);
      if (!tool) return error(msg.id, -32602, `Unknown tool: ${String(msg.params?.name)}`);
      try {
        const text = await tool.handler((msg.params?.arguments as Record<string, unknown>) ?? {});
        return result(msg.id, { content: [{ type: "text", text }], isError: false });
      } catch (e) {
        return result(msg.id, { content: [{ type: "text", text: `Error: ${(e as Error).message}` }], isError: true });
      }
    }
    default:
      return isNotification ? null : error(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

const result = (id: JsonRpcRequest["id"], value: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result: value });
const error = (id: JsonRpcRequest["id"], code: number, message: string) => ({
  jsonrpc: "2.0",
  id: id ?? null,
  error: { code, message },
});
const json = (value: unknown) => Response.json(value, { headers: { "content-type": "application/json" } });
