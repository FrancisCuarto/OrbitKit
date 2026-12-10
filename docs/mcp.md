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
| `godot_docs_search` | `query`, optional `class` (includes parents), `kind`, `limit` | Ranked entries from the official Godot 4.7.2 class reference: id, signature, first paragraph. Godot 3 names in the query are flagged with their Godot 4 replacement. |
| `godot_class_ref` | `class`, optional `member` | A class (inheritance, description, members) or one member's exact signature and full description with GDScript samples. Suggests names on a miss (`Spatial` → `Node3D`). |

### `gdscript_check` in detail
1. **Godot 3 rules**: `yield`, `export`/`onready`/`tool` keywords, `setget`, `File`/`Directory`, `KinematicBody`, `Spatial`, `Pool*Array`, `.instance()`, `rand_range`, `deg2rad`, `change_scene`, string-based `connect`, `move_and_slide(args)` (errors); `TileMap` and `emit_signal("…")` (warnings). Comments and string contents are ignored.
2. **Real Godot parser**: runs `godot --headless --check-only`. For project files it runs inside your project, so `class_name` and autoload references resolve. Set `GODOT_BIN` if `godot` is not on your `PATH`. If Godot is not found, the result says the parser was **skipped**; it is never reported as passing.

### Godot docs search in detail
The class reference ships inside the package (`data/godot-docs.json.gz`, 1.5 MB, 1,071 classes and 25,379 entries), so it works offline and matches the Godot version it was built from. The first search builds the index in about a second.

Ranking is lexical (BM25 over name, class, signature and description) plus:
- **identifier-aware tokens**: `CharacterBody2D` → `character body 2d`, `is_on_floor` → `floor`, with a light stemmer;
- **Godot 3 → 4 aliases**: `KinematicBody2D` → `CharacterBody2D`, `yield` → `await`, `idle_frame` → `process_frame`;
- **name coverage**: `is_action_just_pressed` beats `is_action_just_pressed_by_event` for the same words;
- **popularity**: how often the reference itself links to a class or member;
- a small table of everyday synonyms (`ground` → `floor`, `tile` → `cell`).

#### Retrieval eval
`packages/cli/evals/docs-retrieval.json` has 50 agent-style queries, each with every acceptable answer. They were written before the ranker and split into **dev** (used for tuning) and **test** (only for reporting):

| Ranker | Split | R@1 | R@5 | R@10 | MRR |
|---|---|---|---|---|---|
| Plain BM25 | test | 40% | 68% | 80% | 0.531 |
| Current | dev | 52% | 76% | 100% | 0.631 |
| Current | test | 56% | 96% | 96% | 0.696 |

With 25 queries per split, one query is 4 points, so read these as rough. The remaining misses are vocabulary gaps ("rotate towards the mouse" → `look_at`) that embeddings would handle; a hybrid ranker is the next step. Run it with:

```bash
pnpm --filter @francisiv/vgskillframe build && pnpm --filter @francisiv/vgskillframe eval:docs -- --misses
```

To rebuild the index for another Godot version, see the header of `packages/cli/scripts/build-godot-docs.mjs`.

## Optional: Context7
`vgskillframe mcp add ctx7` adds [Context7](https://context7.com) (`npx -y ctx7 mcp`) for version-specific documentation lookups.

## Migrating from versions before 0.9.0
Older versions wrote `godot-lsp`, `godot-engine-bridge`, `godot-docs`, `godot-scene-inspector` and `godot-gut-runner` into `.mcp.json`, pointing at `@devdock/mcp-*` packages that were **never published**, so agents failed to start them. `vgskillframe init` and `vgskillframe mcp add` now remove those entries (only the ones with `@devdock/mcp-*` arguments; your own servers are never touched) and add `vgskillframe` instead.

## Development
- Source: `packages/cli/src/mcp/` (`server.ts`, `godotProject.ts`, `gdscriptCheck.ts`, `godotDocs.ts`, `docsEval.ts`).
- Tests: `packages/cli/src/__tests__/mcpServer.test.ts` uses the official SDK client over an in-memory transport; the Godot parser test runs only when Godot is installed.
- Debug with the MCP Inspector: `npx @modelcontextprotocol/inspector vgskillframe mcp serve`.
- The server writes nothing to stdout except protocol messages; logs go to stderr.
