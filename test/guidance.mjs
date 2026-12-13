import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const names = [
  "get_screen", "update_screen", "list_design_systems", "create_project",
  "edit_screens", "generate_variants", "generate_screen_from_text",
  "create_design_system", "create_design_system_from_design_md",
  "upload_design_md", "update_design_system", "apply_design_system", "download_file",
];
const tools = [...names, "future_tool"].map(name => ({
  name,
  description: "Original instructions for " + name,
  inputSchema: { type: "object", properties: { name: { type: "string" } } },
}));
let forwarded;
const upstream = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const { id, method, params } = JSON.parse(body);
  let result = {};
  if (method === "tools/list") result = { tools };
  if (method === "tools/call") {
    forwarded = params;
    result = { content: [{ type: "text", text: "original result" }] };
  }
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ jsonrpc: "2.0", id, result }));
});
upstream.listen(0, "127.0.0.1");
await once(upstream, "listening");
const client = new Client({ name: "offline-test", version: "1" });
try {
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: ["server.js"],
    env: {
      STITCH_API_KEY: "local-test-only",
      STITCH_MCP_URL: "http://127.0.0.1:" + upstream.address().port,
    },
  }));
  const first = await client.listTools();
  assert.deepEqual(await client.listTools(), first);
  assert.deepEqual(first.tools.map(t => t.name), [...names, "future_tool", "download_assets"]);
  for (const original of tools) {
    const actual = first.tools.find(t => t.name === original.name);
    assert.deepEqual(actual.inputSchema, original.inputSchema);
    assert.ok(actual.description.includes(original.description));
    if (names.includes(original.name)) assert.notEqual(actual.description, original.description);
    else assert.deepEqual(actual, original);
  }
  assert.match(first.tools.at(-1).description, /outputDir/);
  const call = { name: "get_screen", arguments: { name: "projects/1/screens/2" } };
  const result = await client.callTool(call);
  assert.deepEqual(forwarded.arguments, call.arguments);
  assert.equal(forwarded.name, call.name);
  assert.equal(result.content[0].text, "original result");
  console.log("PASS: tool guidance, discovery refresh, schemas and call forwarding");
} finally {
  await client.close();
  upstream.close();
}
