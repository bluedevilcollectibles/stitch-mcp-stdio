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
const guidance = {
  get_screen:
    "Read one screen by its full resource name (for example, projects/123/screens/456). Use " +
    "list_screens to find the name first. The returned screen may include HTML and screenshot file " +
    "references. Pass a file name to download_file to read its contents.",
  update_screen:
    "Use for a direct replacement when you already have HTML or screenshot bytes. Supply the " +
    "screen resource name and the corresponding base64 field (htmlCodeBase64 or screenshotBase64). " +
    "Limit updateMask to the intended fields. This changes the existing screen and returns its " +
    "updated record. For a natural-language change, use edit_screens.",
  list_design_systems:
    "Find reusable styles before creating or changing one. Pass projectId for the target project. " +
    "Review the returned design systems and select the intended asset before using " +
    "apply_design_system on screens or update_design_system on the style itself.",
  create_project:
    "Start a separate workspace for a new design. Check list_projects first if the user may " +
    "already have one. Give title a recognizable name, such as Store checkout. Save the returned " +
    "project identifier for later screen generation. This creates a persistent project.",
  edit_screens:
    "Use a prompt to revise selected screens in place. Get selectedScreenIds from list_screens for " +
    "the same projectId and describe the desired change in prompt. Inspect the resulting design " +
    "before further edits. Use generate_variants for alternatives or update_screen for exact file " +
    "replacements.",
  generate_screen_from_text:
    "Start a new screen from a brief. To revise a specific existing screen choose edit_screens, or " +
    "use generate_variants to explore alternatives based on it.",
  generate_variants:
    "Explore alternative designs based on selectedScreenIds. Specify the variation in prompt and " +
    "variantOptions. Choose edit_screens for a targeted revision to the original.",
  create_design_system:
    "Start from design settings such as palette and typography. For an existing DESIGN.md file, " +
    "begin with upload_design_md. To revise an existing asset, use update_design_system.",
  upload_design_md:
    "First step for a local DESIGN.md file. Supply its base64 content in designMdBase64 and the " +
    "target projectId. Use the returned screen reference in the import step.",
  create_design_system_from_design_md:
    "Import an already uploaded DESIGN.md. Identify the upload with selectedScreenInstance in the " +
    "same project. Use create_design_system to start from style settings instead.",
  update_design_system:
    "Change a design system's definition by resource name. To style selected screens with an " +
    "existing definition, use apply_design_system.",
  apply_design_system:
    "Choose an existing assetId from list_design_systems and target only the requested screen " +
    "instances. To change the shared style definition itself, use update_design_system.",
  download_file: "Read one file into the response. For a project export to a local folder, choose download_assets.",
  download_assets:
    "Export a project's screens and assets to disk on the MCP server host. Pass projectId and a " +
    "writable outputDir, preferably an empty directory to avoid replacing existing files. Returns " +
    "a text confirmation with the destination. To retrieve one screen's HTML or image in the " +
    "response, use download_file.",
};

function describeTool(tool) {
  if (!Object.hasOwn(guidance, tool.name)) return tool;
  const description = [tool.description, guidance[tool.name]].filter(Boolean).join("\n\n");
  return { ...tool, description };
}

// Decorate the list after the SDK refreshes discovery and adds its local export tool.
class StitchTransport extends StdioServerTransport {
  send(message) {
    const result = message.result;
    if (!Array.isArray(result?.tools) || result.content) return super.send(message);
    return super.send({ ...message, result: { ...result, tools: result.tools.map(describeTool) } });
  }
}

const transport = new StitchTransport();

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
