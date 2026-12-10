import { beforeAll, describe, expect, it } from "vitest";
import { handleMcp, type McpTool } from "../src/lib/mcp-server";

// Workers provide crypto.subtle.timingSafeEqual; Node doesn't.
beforeAll(() => {
  const subtle = crypto.subtle as SubtleCrypto & { timingSafeEqual?: (a: ArrayBufferView, b: ArrayBufferView) => boolean };
  subtle.timingSafeEqual ??= (a, b) => Buffer.compare(Buffer.from(a as Uint8Array), Buffer.from(b as Uint8Array)) === 0;
});

const tools: McpTool[] = [
  {
    name: "echo",
    description: "Echoes text",
    inputSchema: { type: "object", properties: { text: { type: "string" } } },
    handler: async (args) => String(args.text),
  },
];
const opts = { name: "test", version: "1.0.0", secret: "s3cret", tools };

const json = async (res: Promise<Response>): Promise<any> => (await res).json();
const rpc = (body: unknown, auth = "Bearer s3cret") =>
  handleMcp(new Request("https://x/mcp", { method: "POST", headers: { authorization: auth }, body: JSON.stringify(body) }), opts);

describe("handleMcp", () => {
  it("rejects a wrong token", async () => {
    expect((await rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, "Bearer nope")).status).toBe(401);
  });

  it("negotiates the protocol version", async () => {
    const res = await json(rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }));
    expect(res.result.protocolVersion).toBe("2025-06-18");
    expect(res.result.capabilities.tools).toBeDefined();
  });

  it("lists and calls tools", async () => {
    const list = await json(rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }));
    expect(list.result.tools[0].name).toBe("echo");
    const call = await json(
      rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "echo", arguments: { text: "hi" } } }),
    );
    expect(call.result.content[0].text).toBe("hi");
  });

  it("accepts notifications with 202", async () => {
    expect((await rpc({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
  });

  it("returns method-not-found for unknown requests", async () => {
    const res = await json(rpc({ jsonrpc: "2.0", id: 4, method: "resources/list" }));
    expect(res.error.code).toBe(-32601);
  });
});
