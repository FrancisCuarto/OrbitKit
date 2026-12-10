# VGSkillFrame (Videogame Skill Frame) CLI Reference

The official command-line interface for Godot 4 & Blender developers and AI coding agents.

Package on NPM: [`@francisiv/vgskillframe`](https://www.npmjs.com/package/@francisiv/vgskillframe)

---

## Installation

### Global Installation via NPM
```bash
npm install -g @francisiv/vgskillframe
```

### Zero-Install (On-Demand with NPX)
```bash
npx @francisiv/vgskillframe doctor
npx @francisiv/vgskillframe scan .
```

> **Note**: `vgskillframe`, `vgskill`, `orbitkit`, and `devdock` binary aliases are registered in your system PATH upon installation. You can use whichever you prefer.

---

## Commands

### `vgskillframe ui` / `vgskillframe gui`
Launches the interactive VGSkillFrame GUI web dashboard in your default browser.
- Visual dashboard for Godot 4 projects, AI Skills, MCP servers, and diagnostics.
- 1-click install for curated AI skills (`godot4-syntax-guardian`, `gdscript-fsm-master`, etc.).
- 1-click configuration for Godot MCP servers in `.mcp.json`.
- Live system diagnostics and real-time execution log drawer.

```bash
vgskillframe ui
vgskillframe gui --port 5000
vgskillframe ui --no-open
```

### `vgskillframe doctor`
Performs comprehensive diagnostic checks of your local development environment:
- Verifies Node.js runtime version.
- Locates Godot 4 binary in system `PATH`.
- Tests local GDScript Language Server (LSP) connectivity on port `6005`.
- Validates the current project structure and context.

```bash
vgskillframe doctor
```

### `vgskillframe scan [directory]`
Recursively searches your system or a specified folder for Godot projects (`project.godot`).
- Identifies Godot version and settings.
- Lists installed addons under `res://addons/`.
- Inspects configured AI Skills under `.agents/skills/`.
- Verifies `.mcp.json` configuration.
- Flags available version updates.

```bash
vgskillframe scan .
vgskillframe scan ~/Games/
```

### `vgskillframe init [--create-project]`
Initializes VGSkillFrame inside an existing Godot project (a folder containing `project.godot`).
- Creates local `.devdock/` configuration directory.
- Installs the core `godot4-syntax-guardian` AI skill into `.agents/skills/`.
- Configures the `vgskillframe` MCP server in `.mcp.json` and removes unpublished servers added by older versions.
- Installs and enables the `addons/vgskillframe` editor plugin (the **VGSkillFrame** main-screen tab).

```bash
cd my-godot-project
vgskillframe init
```

**Safety rules (since 0.8.0):**
- If the folder has no `project.godot`, `init` stops and explains why. It never creates one on its own.
- `--create-project` explicitly creates an empty Godot 4 project in the current folder.
- `init` always refuses your **home folder** and the **filesystem root**, even with `--create-project`. A `project.godot` there makes Godot's desktop launcher try to *run* that folder as a game ("no main scene defined") instead of opening the editor.
- The same rules apply to the **Init** button of the web dashboard (`vgskillframe ui`).

### `vgskillframe check [--json] [--force]`
Checks the remote `catalog.json` (with ETag + local cache in `~/.local/state/vgskillframe/state.json`) for new AI Skills, outdated project skills, and newer CLI versions without modifying project files.
- `--json`: Outputs a machine-readable `UpdateReport` JSON object without colors or spinners.
- `--force`: Bypasses the cached `nextCheckAt` interval and queries the remote catalog immediately.
- `--notify`: Emits deduplicated desktop notifications and updates `.devdock/update-available.json`.

```bash
vgskillframe check
vgskillframe check --force
vgskillframe check --json
```

### `vgskillframe watch [--interval <minutes>] [--auto-update] [--notify]`
Runs a foreground daemon that periodically checks for catalog updates (with jitter and exponential backoff when offline) and optionally applies patch/minor skill updates.

```bash
vgskillframe watch --interval 60 --auto-update --notify
```

### `vgskillframe autoupdate <enable|disable>`
Configures OS-native background update checks (systemd user timer on Linux, LaunchAgent on macOS, or `schtasks` on Windows) with zero resident daemon overhead.

```bash
vgskillframe autoupdate enable --every 6h
vgskillframe autoupdate disable
```

### `vgskillframe update [--all]`
Checks installed skills and addons against latest catalog versions.
- Running without flags updates the current project.
- Running with `--all` recursively updates every Godot project found on your system.

```bash
vgskillframe update           # Current project
vgskillframe update --all     # Batch update across all local projects
```

### `vgskillframe skill list`
Displays all verified, curated AI Skills designed specifically for Godot 4 and GDScript.

```bash
vgskillframe skill list
```

### `vgskillframe skill install <skill-id>`
Installs or updates a curated AI skill into `.agents/skills/<skill-id>/` and `.claude/skills/<skill-id>/`. Compatible with AI assistants such as Antigravity, Claude Code, Cursor, and Windsurf.

```bash
vgskillframe skill install godot4-syntax-guardian
vgskillframe skill install gdscript-fsm-master
vgskillframe skill install ctx7-docs-fetcher
```

### `vgskillframe mcp list`
Lists all verified Model Context Protocol (MCP) servers tailored for Godot 4.

```bash
vgskillframe mcp list
```

### `vgskillframe mcp add <server-id>`
Configures an MCP server (`vgskillframe` or `ctx7`) into `.mcp.json` in the current project root.

```bash
vgskillframe mcp add vgskillframe
vgskillframe mcp add ctx7
```

### `vgskillframe mcp serve [--project <dir>]`
Runs the VGSkillFrame MCP server over stdio. You normally never run this yourself: your agent starts it from `.mcp.json`. The Godot project is found by walking up from the current folder, or set with `--project`. See [mcp.md](mcp.md).

### `vgskillframe mcp stats [--project <dir>] [--days <n>] [--json]`
Summarises the local usage log the MCP server writes (`.devdock/mcp-usage.jsonl`): calls, errors and p50/p95 latency per tool, response size, clients, top docs searches, and docs searches that returned nothing. Nothing leaves your machine; `VGSF_MCP_LOG=0` turns logging off.

### `vgskillframe docs search <query...> [--class <name>] [--limit <n>]`
Searches the bundled Godot 4 class reference, same ranking as the `godot_docs_search` MCP tool (hybrid when `VGSF_EMBEDDINGS` is set).

### `vgskillframe docs ref <class> [member]`
Prints a class, or one member's signature and description.

### `vgskillframe docs index`
Embeds every docs entry once with the provider in `VGSF_EMBEDDINGS`, enabling full vector recall. See [mcp.md](mcp.md#optional-semantic-search-embeddings).

### `vgskillframe port <file> [--provider <name>] [--model <id>] [--out <file> | --write]`
Ports a Godot 3 script to Godot 4 with an AI agent that checks its own drafts with the Godot parser and the class reference. See [agent.md](agent.md).

---

## Environment Variables

| Variable | Effect |
|---|---|
| `VGSKILLFRAME_NO_UPDATE_CHECK=1` / `ORBITKIT_NO_UPDATE_CHECK=1` | Disables all passive background update checks and banners. |
| `VGSKILLFRAME_CATALOG_URL` / `ORBITKIT_CATALOG_URL` | Overrides the remote `catalog.json` URL (HTTPS required, or `http://localhost` in tests). |
| `VGSKILLFRAME_CONFIG` / `ORBITKIT_CONFIG` | Overrides the path to `config.json`. |
| `CI=true` | Automatically disables passive background checks and terminal banners. |
| `NO_COLOR=1` | Disables ANSI colors in terminal output. |
| `GODOT_BIN` | Godot 4 binary used by `gdscript_check` and `port` (default: `godot` on `PATH`). |
| `VGSF_EMBEDDINGS` | Optional semantic docs search: `ollama[:model]`, `openai`, `gemini`, `mistral`, `openai-compatible:<model>` or `transformers`. |
| `VGSF_MCP_LOG=0` | Stops the MCP server from writing `.devdock/mcp-usage.jsonl`. |
