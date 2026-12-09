# stitch-mcp-stdio

[![bluedevilcollectibles/stitch-mcp-stdio MCP server](https://glama.ai/mcp/servers/bluedevilcollectibles/stitch-mcp-stdio/badges/score.svg)](https://glama.ai/mcp/servers/bluedevilcollectibles/stitch-mcp-stdio)

Stable stdio MCP server for [Google Stitch](https://stitch.withgoogle.com) AI UI design tool.

Drop-in replacement for `@_davideast/stitch-mcp` that eliminates the proxy layer crash (libuv `UV_HANDLE_CLOSING` assertion failure on Windows and intermittent connection drops on other platforms).

## Why this exists

The official `@_davideast/stitch-mcp` package runs a proxy subprocess that suffers from a [libuv bug](https://github.com/libuv/libuv/issues) causing random crashes, especially on Windows. This package uses the same `@google/stitch-sdk` under the hood but connects via stdio transport directly -- no proxy process, no crash.

## Setup

Requires Node.js 18 or newer. On Node 18 to 20.18.0, npm prints an `EBADENGINE` warning
for some dependencies; it is only a warning and the server runs. If you have turned on
npm's `engine-strict` setting, use Node.js 20.18.1 or newer.

### 1. Get a Stitch API key

Go to [stitch.withgoogle.com](https://stitch.withgoogle.com) -> Profile -> Settings -> API Key.

### 2. Configure your MCP client

Point any MCP-compatible client (Claude Code, Claude Desktop, Cursor, Gemini CLI, VS Code) at `npx stitch-mcp-stdio`:

```json
{
  "mcpServers": {
    "stitch": {
      "command": "npx",
      "args": ["-y", "stitch-mcp-stdio"],
      "env": {
        "STITCH_API_KEY": "your-api-key"
      }
    }
  }
}
```

`npx -y` downloads + runs the latest version without a permanent install. To pin a version use `stitch-mcp-stdio@1.1.1`.

### Alternative: local clone (if you'd rather not use npx)

```bash
git clone https://github.com/bluedevilcollectibles/stitch-mcp-stdio.git
cd stitch-mcp-stdio
npm install
```

Then point the client at `node /path/to/stitch-mcp-stdio/server.js` instead of `npx`.

## Available tools

Tools come live from Google's Stitch service when the server starts, so new Stitch tools appear without a new release of this package. The one exception is `download_assets`, which the Stitch SDK provides locally. As of v1.1.0 (December 2026) that is 19 tools:

| Tool | Description |
|------|-------------|
| `create_project` | Create a new Stitch project |
| `get_project` | Get a project's details |
| `update_project` | Update a project's title, theme, visibility or screen layout |
| `delete_project` | Delete a project |
| `list_projects` | List projects, most recently updated first |
| `list_screens` | List the screens in a project |
| `get_screen` | Get a screen's details |
| `update_screen` | Replace a screen's HTML code or screenshot |
| `download_file` | Download a screen's HTML code or screenshot |
| `generate_screen_from_text` | Generate a new screen from a text prompt |
| `edit_screens` | Edit existing screens with a text prompt |
| `generate_variants` | Generate variants of existing screens |
| `upload_design_md` | Upload a DESIGN.md file to a project |
| `create_design_system` | Create a design system for a project |
| `create_design_system_from_design_md` | Create a design system from an uploaded DESIGN.md |
| `update_design_system` | Update a design system |
| `list_design_systems` | List a project's design systems |
| `apply_design_system` | Apply a design system to screens |
| `download_assets` | Download screens and assets to a local folder |

## Testing

```bash
npm test
```

Without `STITCH_API_KEY` set, this checks that the server refuses to start without a key. With the key set, it also starts the server, lists its tools and makes one read-only call (`list_projects`).

## How it works

```
MCP Client (Claude, Cursor, etc.)
    |
    | stdio (stdin/stdout)
    |
stitch-mcp-stdio (this package)
    |
    | HTTPS (API key auth)
    |
stitch.googleapis.com/mcp
```

No proxy subprocess. No libuv handle management. Just stdio in, API calls out.

## Built by

[Blue Devil Collectibles](https://bluedevilcollectibles.com) -- makers of [LiveSeller Pro](https://livesellerpro.app), inventory and live selling tools for comic shops, card shops, and collectibles dealers.

We built this MCP server to power our AI design pipeline. If you sell on WhatNot, manage pull lists, or run a brick-and-mortar shop, check out what we're building.

## License

MIT
