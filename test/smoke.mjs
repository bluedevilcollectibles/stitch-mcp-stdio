// Smoke test: start server.js over stdio the way an MCP client does.
//
// Without STITCH_API_KEY: checks the server refuses to start (fails closed).
// With STITCH_API_KEY:    lists tools and makes one read-only call (list_projects).
//
// Usage: node test/smoke.mjs   (exit code 0 = pass)

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const server = path.join(here, "..", "server.js");

function fail(msg) {
  console.error("FAIL: " + msg);
  process.exit(1);
}

// 0. On Node older than 20.18.1 the server must refuse with a clear message.
const [maj, min, pat] = process.versions.node.split(".").map(Number);
const supported = maj > 20 || (maj === 20 && (min > 18 || (min === 18 && pat >= 1)));
if (!supported) {
  const old = spawnSync(process.execPath, [server], { env: { ...process.env }, encoding: "utf8", timeout: 15000 });
  if (old.status === 0) fail("server started on unsupported Node " + process.version);
  if (!/needs Node\.js 20\.18\.1 or newer/.test(old.stderr)) fail("unclear error on old Node: " + old.stderr.slice(0, 300));
  console.log("PASS: clear error on unsupported Node " + process.version);
  process.exit(0);
}

// 1. Fail-closed check: no key means a clear error and a non-zero exit.
const noKeyEnv = { ...process.env };
delete noKeyEnv.STITCH_API_KEY;
const r = spawnSync(process.execPath, [server], { env: noKeyEnv, encoding: "utf8", timeout: 15000 });
if (r.status === 0) fail("server started without STITCH_API_KEY");
if (!/STITCH_API_KEY/.test(r.stderr)) fail("missing-key error does not name STITCH_API_KEY: " + r.stderr.slice(0, 300));
console.log("PASS: refuses to start without STITCH_API_KEY");

if (!process.env.STITCH_API_KEY) {
  console.log("SKIP: live checks (STITCH_API_KEY not set)");
  process.exit(0);
}

// 2. Live check: connect, list tools, call one read-only tool.
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [server],
  env: { ...process.env },
  stderr: "inherit",
});
const client = new Client({ name: "stitch-mcp-stdio-smoke", version: "1.0.0" });

const timer = setTimeout(() => fail("timed out after 60s"), 60000);
try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  if (!tools.length) fail("server listed zero tools");
  console.log(`PASS: ${tools.length} tools listed: ${tools.map((t) => t.name).join(", ")}`);

  if (!tools.some((t) => t.name === "list_projects")) fail("list_projects tool not found");
  const res = await client.callTool({ name: "list_projects", arguments: {} });
  if (res.isError) fail("list_projects returned an error: " + JSON.stringify(res.content).slice(0, 300));
  console.log("PASS: list_projects call succeeded");
} catch (err) {
  fail(err.message);
} finally {
  clearTimeout(timer);
  await client.close().catch(() => {});
}
process.exit(0);
