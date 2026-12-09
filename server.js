#!/usr/bin/env node

/**
 * stitch-mcp-stdio
 *
 * Stable stdio MCP server for Google Stitch (stitch.withgoogle.com).
 * Drop-in replacement for @_davideast/stitch-mcp that avoids the libuv
 * proxy crash on Windows (and anywhere else the proxy layer is flaky).
 *
 * Uses @google/stitch-sdk's StitchProxy class with a stdio transport
 * instead of spawning a proxy subprocess.
 *
 * Auth: Set STITCH_API_KEY environment variable.
 *
 * Usage in .mcp.json:
 *   {
 *     "mcpServers": {
 *       "stitch": {
 *         "command": "node",
 *         "args": ["path/to/stitch-mcp-stdio/server.js"],
 *         "env": { "STITCH_API_KEY": "your-key" }
 *       }
 *     }
 *   }
 */

// The Stitch SDK pulls in undici 7, which expects a global File class.
// Node 20+ has one. Node 18.13+ and 19.2+ ship the same class in node:buffer;
// Node 18.0-18.12 and 19.0-19.1 have Blob but no File, so they get a minimal
// stand-in. Tested live against Stitch on Node 18.0.0, 18.12.1, 18.13.0,
// 18.20.8, 19.0.0, 19.1.0, 20.0.0 and 22. Do this before importing the SDK;
// Node older than 18 gets a clear message instead of
// "ReferenceError: File is not defined".
if (typeof globalThis.File === "undefined") {
  const { File } = await import("node:buffer");
  if (File) {
    globalThis.File = File;
  } else if (typeof globalThis.Blob === "function") {
    globalThis.File = class File extends Blob {
      constructor(bits, name, options = {}) {
        super(bits, options);
        this.name = String(name);
        this.lastModified = options.lastModified ?? Date.now();
      }
      get [Symbol.toStringTag]() {
        return "File";
      }
    };
  }
}
if (typeof globalThis.File === "undefined") {
  process.stderr.write(
    `ERROR: stitch-mcp-stdio needs Node.js 18 or newer; this is ${process.version}.\n` +
      "Upgrade Node.js (https://nodejs.org) and restart your MCP client.\n"
  );
  process.exit(1);
}

const { StitchProxy } = await import("@google/stitch-sdk");
const { StdioServerTransport } = await import("@modelcontextprotocol/sdk/server/stdio.js");

const apiKey = process.env.STITCH_API_KEY;
if (!apiKey) {
  process.stderr.write(
    "ERROR: STITCH_API_KEY environment variable is required.\n" +
      "Get your key from stitch.withgoogle.com -> Profile -> Settings -> API Key\n"
  );
  process.exit(1);
}

const proxy = new StitchProxy({ apiKey });
const transport = new StdioServerTransport();

// Clean shutdown on signals
function shutdown() {
  proxy.close().catch(() => {}).finally(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

try {
  await proxy.start(transport);
} catch (err) {
  process.stderr.write(`Failed to start Stitch MCP server: ${err.message}\n`);
  process.exit(1);
}
