# VGSkillFrame MCP Server

VGSkillFrame includes a [Model Context Protocol](https://modelcontextprotocol.io) server **inside the CLI**. Any MCP client (Claude Code, Cursor, Windsurf, Antigravity, VS Code…) can use it to understand and check a Godot 4 project.

## Setup
`vgskillframe init` adds it to the project's `.mcp.json`. To add it by hand:

```bash
vgskillframe mcp add vgskillframe
```

which writes:

```json
{
  "mcpServers": {
    "vgskillframe": {
      "command": "npx",
      "args": ["-y", "@francisiv/vgskillframe@latest", "mcp", "serve"]
    }
  }
}
```

The server looks for `project.godot` in the folder the client starts it in, then in parent folders. Use `vgskillframe mcp serve --project path/to/game` to point at another folder.

## Tools
All tools are **read-only**, and every path argument is confined to the project folder (`res://` paths and relative paths are accepted; `..` escapes are refused).

| Tool | Input | Returns |
|---|---|---|
| `godot_project_info` | none | Project name, main scene (or a warning if none is set), feature version, autoloads, enabled editor plugins, input actions. |
| `godot_scene_tree` | `scene`: e.g. `res://main.tscn` | Node hierarchy as a tree: node types, attached scripts, instanced sub-scenes, groups. |
| `gdscript_check` | `path` (project script) **or** `code` (snippet) | Diagnostics with line numbers from two sources, listed below. |
| `godot_editor_state` | none | The scene open in the Godot editor and its nodes, as exported by the VGSkillFrame editor tab, with how old the snapshot is. |
| `godot_last_crash` | none | Last recorded game run (`vgskillframe record`): status, errors with `file:line`, last input events. |

### `gdscript_check` in detail
1. **Godot 3 rules**: `yield`, `export`/`onready`/`tool` keywords, `setget`, `File`/`Directory`, `KinematicBody`, `Spatial`, `Pool*Array`, `.instance()`, `rand_range`, `deg2rad`, `change_scene`, string-based `connect`, `move_and_slide(args)` (errors); `TileMap` and `emit_signal("…")` (warnings). Comments and string contents are ignored.
2. **Real Godot parser**: runs `godot --headless --check-only`. For project files it runs inside your project, so `class_name` and autoload references resolve. Set `GODOT_BIN` if `godot` is not on your `PATH`. If Godot is not found, the result says the parser was **skipped**; it is never reported as passing.

## Optional: Context7
`vgskillframe mcp add ctx7` adds [Context7](https://context7.com) (`npx -y ctx7 mcp`) for version-specific documentation lookups.

## Migrating from versions before 0.9.0
Older versions wrote `godot-lsp`, `godot-engine-bridge`, `godot-docs`, `godot-scene-inspector` and `godot-gut-runner` into `.mcp.json`, pointing at `@devdock/mcp-*` packages that were **never published**, so agents failed to start them. `vgskillframe init` and `vgskillframe mcp add` now remove those entries (only the ones with `@devdock/mcp-*` arguments; your own servers are never touched) and add `vgskillframe` instead.

## Development
- Source: `packages/cli/src/mcp/` (`server.ts`, `godotProject.ts`, `gdscriptCheck.ts`).
- Tests: `packages/cli/src/__tests__/mcpServer.test.ts` uses the official SDK client over an in-memory transport; the Godot parser test runs only when Godot is installed.
- Debug with the MCP Inspector: `npx @modelcontextprotocol/inspector vgskillframe mcp serve`.
- The server writes nothing to stdout except protocol messages; logs go to stderr.
