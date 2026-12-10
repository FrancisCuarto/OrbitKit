<div align="center">

<img src="https://github.com/FrancisCuarto/OrbitKit/raw/main/docs/assets/vgskillframe-logo.png" alt="VGSkillFrame Logo" width="140" style="border-radius: 20px; margin-bottom: 12px;" />

# 🚀 VGSkillFrame — Videogame Skill Frame
### Godot 4 & Blender 3D AI Skills, MCP Servers & Package Manager CLI

**The Interactive Web GUI, TUI, Model Context Protocol (MCP) Bridge & Curated AI Coding Skills Ecosystem for Godot Engine 4.x and Blender 3D Game Developers**

[![Website](https://img.shields.io/badge/Website-vgskillframe.vercel.app-10b981?style=flat-square&logo=vercel&logoColor=white)](https://vgskillframe.vercel.app)
[![npm version](https://img.shields.io/npm/v/@francisiv/vgskillframe.svg?style=flat-square&color=478cbf&logo=npm)](https://www.npmjs.com/package/@francisiv/vgskillframe)
[![Godot 4.x](https://img.shields.io/badge/Godot_Engine-4.x-478cbf?style=flat-square&logo=godotengine&logoColor=white)](https://godotengine.org)
[![Blender 4.x](https://img.shields.io/badge/Blender_3D-4.x-e87d0d?style=flat-square&logo=blender&logoColor=white)](https://www.blender.org)
[![MCP Ready](https://img.shields.io/badge/MCP-Model_Context_Protocol-8b5cf6?style=flat-square)](https://modelcontextprotocol.io)
[![license](https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square)](https://github.com/FrancisCuarto/OrbitKit/blob/main/LICENSE)

**VGSkillFrame (`@francisiv/vgskillframe` / `vgskillframe` / `orbitkit` / `devdock`)** keeps all your local **Godot 4** and **Blender 3D** game projects continuously synchronized with anti-hallucination **GDScript 4 AI Skills**, **Model Context Protocol (MCP) servers** (`Context7`, `Godot LSP`, `Scene Inspector`, `GUT Runner`), and verified **Godot Editor Addons** — compatible out of the box with **Claude Code**, **Cursor**, **Windsurf**, **Antigravity**, and **GitHub Copilot**.

[🌐 Live Website & Docs](https://vgskillframe.vercel.app) • [📦 NPM Package](https://www.npmjs.com/package/@francisiv/vgskillframe) • [📚 Architecture Docs](https://github.com/FrancisCuarto/OrbitKit/tree/main/docs) • [🐛 Report Issue](https://github.com/FrancisCuarto/OrbitKit/issues)

</div>

---

<div align="center">

## 🎬 Overview & Workflow Demo

https://github.com/FrancisCuarto/OrbitKit/raw/main/docs/assets/orbitkit-preview.mp4

<p align="center">
  <video src="https://github.com/FrancisCuarto/OrbitKit/raw/main/docs/assets/orbitkit-preview.mp4" controls="controls" muted="muted" playsinline="playsinline" poster="https://github.com/FrancisCuarto/OrbitKit/raw/main/docs/assets/orbitkit-preview-poster.png" width="100%" style="border-radius: 12px; border: 1px solid #30363d; box-shadow: 0 10px 30px rgba(0,0,0,0.5);">
    <a href="https://github.com/FrancisCuarto/OrbitKit/raw/main/docs/assets/orbitkit-preview.mp4">
      <img src="https://github.com/FrancisCuarto/OrbitKit/raw/main/docs/assets/orbitkit-preview-poster.png" alt="VGSkillFrame Overview Video" width="100%" style="border-radius: 12px;" />
    </a>
  </video>
</p>

</div>

---

## ✨ Why VGSkillFrame (Videogame Skill Frame) for Godot 4 & Blender?

Most AI coding assistants hallucinate legacy **Godot 3.x GDScript** (`KinematicBody2D`, `yield()`, old `TileMap`, invalid `.tscn` UIDs) because their training cutoffs mix Godot 3 and Godot 4 APIs.

**VGSkillFrame** solves this with a single command:
- 🧠 **9 Curated Godot 4 & Blender 3D AI Skills**: Enforces strict GDScript 4.3+ static typing, `CharacterBody2D/3D`, `TileMapLayer`, `FileAccess`, decoupled Finite State Machines, shaders, multiplayer ENet, and Blender-to-Godot `.glb` pipelines in `.agents/skills/` and `.claude/skills/`.
- 🔌 **6 Zero-Config Godot MCP Servers**: Connects your AI agent directly to the Godot 4 GDScript Language Server (`localhost:6005`), Upstash `Context7` live docs, `.tscn`/`.tres` scene hierarchy inspector, and GUT unit test runner via `.mcp.json`.
- 🖥️ **Interactive Web GUI Dashboard & TUI**: Run `vgskillframe` (or `vgskillframe ui`) to open the local Web GUI Dashboard or interactive terminal menu to browse skills, toggle MCP servers, scan projects, and manage updates visually.
- 🔔 **Continuous Background Auto-Updater**: Uses HTTP `ETag` caching and OS-native schedulers (`systemd`, `launchd`, `schtasks`) to detect and apply verified skill updates with atomic rollback.
- 🔒 **Security-First Installer**: Cryptographic SHA-256/512 checksum verification, strict Zip-Slip defense, and path-traversal protection.

---

## ⚡ Quick Start

### 1. Install Globally via NPM
```bash
npm install -g @francisiv/vgskillframe
```

*Or run on-demand with zero installation:*
```bash
npx @francisiv/vgskillframe doctor
```

> **Aliases:** `vgskillframe`, `vgskill`, `orbitkit` and `devdock` binaries are all registered globally. Use whichever you prefer!

### 2. Launch the Interactive Web GUI or TUI
```bash
vgskillframe
# or explicitly open the browser dashboard:
vgskillframe ui
```

### 3. Diagnose Your Godot & AI Environment
```bash
vgskillframe doctor
```

### 4. Scan & Keep All Local Godot Projects Updated
```bash
vgskillframe scan .
vgskillframe update --all
```

---

## 🛠️ CLI Command Matrix

| Command | Description |
|---|---|
| `vgskillframe` | Launches the interactive VGSkillFrame dashboard / minimalist TUI menu. |
| `vgskillframe ui` *(alias `gui`)* | Launches the interactive VGSkillFrame GUI web dashboard in your browser. |
| `vgskillframe doctor` | Diagnoses Godot 4 binary, LSP port 6005, and project context. |
| `vgskillframe scan [dir]` | Recursively scans for Godot projects and inspects installed addons and skills. |
| `vgskillframe init [--create-project]` | Initializes VGSkillFrame inside a Godot project (requires `project.godot`; `--create-project` creates one). Never runs in your home folder. |
| `vgskillframe check [--json] [--force]` | Checks remote catalog for new/outdated AI skills and CLI updates (works offline via cache). |
| `vgskillframe watch` | Foreground watcher that periodically checks and applies safe skill updates. |
| `vgskillframe autoupdate enable\|disable` | Configures OS-native scheduled checks (`systemd`, `launchd`, `schtasks`). |
| `vgskillframe update [--all]` | Upgrades AI skills and addons to latest verified versions across projects. |
| `vgskillframe upgrade [--check]` | Checks NPM & GitHub releases and self-updates the global `@francisiv/vgskillframe` CLI. |
| `vgskillframe uninstall [--project]` | Uninstalls the global VGSkillFrame CLI or cleans injected skills/MCPs from a project. |
| `vgskillframe skill list` | Lists all 9 verified Godot 4 & Blender 3D AI Skills. |
| `vgskillframe skill install <id>` | Installs an AI skill into `.agents/skills/` and `.claude/skills/`. |
| `vgskillframe mcp list` | Lists the supported MCP servers (`vgskillframe`, `ctx7`). |
| `vgskillframe mcp serve` | Runs the VGSkillFrame MCP server over stdio (your agent starts it from `.mcp.json`). |
| `vgskillframe mcp add <server-id>` | Configures an MCP server directly into `.mcp.json`. |
| `vgskillframe mcp stats [--days N]` | How your AI agent used the MCP tools in this project: calls, errors, latency, top and zero-result docs searches. |
| `vgskillframe docs search <query>` | Searches the bundled Godot 4 class reference from the terminal (`docs ref <Class> [member]` for one entry). |
| `vgskillframe port <file.gd>` | AI agent that ports a Godot 3 script to Godot 4 and only finishes when the Godot parser accepts it. Any provider. |

---

## 🧠 Curated Godot 4 & Blender 3D AI Skills

Pre-configured instruction rulesets (`SKILL.md`) that guide **Antigravity**, **Claude Code**, **Cursor**, and **Windsurf** to generate idiomatic, clean **GDScript 4** and **Blender Python (`bpy`)** code:

| Skill ID | Version | Description |
|---|---|---|
| **`godot4-syntax-guardian`** | `v1.3.0` | Anti-hallucination guard. Enforces `TileMapLayer`, `FileAccess`, `Callable` signals, and prevents Godot 3 syntax. |
| **`gdscript-fsm-master`** | `v1.2.0` | Decoupled Finite State Machine pattern for player controllers and enemy combat AI. |
| **`godot-multiplayer-enet`** | `v1.0.0` | Authoritative multiplayer architecture using `ENetMultiplayerPeer` and `@rpc` decorators. |
| **`godot-shader-vfx`** | `v1.2.0` | 2D & 3D `.gdshader` pipeline, screen distortions, and mobile GPU optimization. |
| **`godot-procedural-generation`** | `v1.1.0` | `FastNoiseLite` algorithms, autotiling, and dynamic `AStar2D`/`AStar3D` pathfinding. |
| **`godot-responsive-ui`** | `v1.1.0` | Responsive UI layouts using `Control` Containers and Anchors (no hardcoded coordinates). |
| **`godot-save-system`** | `v1.0.0` | JSON/binary save pipeline with SHA-256 HMAC integrity signatures. |
| **`ctx7-docs-fetcher`** | `v1.0.0` | Live documentation retrieval protocol via Upstash Context7. |
| **`blender-3d-pipeline`** | `v1.2.0` | Automated Blender 4.x to Godot 4 `.glb`/`.gltf` export pipeline, `-col`/`-navmesh` suffixes, and `bpy` scripts. |

👉 [Read the detailed AI Skills Documentation](https://github.com/FrancisCuarto/OrbitKit/blob/main/docs/skills.md)

---

## 🔌 Godot 4 MCP Server

VGSkillFrame ships its **own MCP server inside the CLI**, so there is nothing else to install. `vgskillframe init` configures it in `.mcp.json`:

```json
{ "mcpServers": { "vgskillframe": { "command": "npx", "args": ["-y", "@francisiv/vgskillframe@latest", "mcp", "serve"] } } }
```

| Tool | What your agent gets |
|---|---|
| `godot_project_info` | Name, main scene, Godot version, autoloads, enabled plugins, input actions. |
| `godot_scene_tree` | A `.tscn` as a readable node tree (types, scripts, instanced scenes, groups). |
| `gdscript_check` | Godot 3 habits that break in Godot 4 (`yield`, `export`, `KinematicBody`, string `connect`…) **plus the real Godot parser** when Godot is installed. |
| `godot_editor_state` | The scene currently open in the editor (exported by the VGSkillFrame tab). |
| `godot_last_crash` | Last game run from the Blackbox: errors with `file:line` and the inputs before them. |
| `godot_docs_search` | Searches the **official Godot 4.7 class reference** (bundled, offline) in plain words or API names, and flags Godot 3 names. Retrieval measured: R@5 96% on a held-out query set. |
| `godot_class_ref` | Exact signature and description of a class or member, including inherited members. |

All tools are read-only and cannot leave the project folder. Optionally add **`ctx7`** (Context7 by Upstash) for version-specific docs:

```bash
vgskillframe mcp add vgskillframe
vgskillframe mcp add ctx7
```

> Versions before 0.9.0 configured `godot-lsp`, `godot-engine-bridge`, `godot-docs`, `godot-scene-inspector` and `godot-gut-runner`. Those packages were never published; `vgskillframe init` and `mcp add` now remove them from `.mcp.json` automatically.

👉 [Read the detailed MCP Documentation](https://github.com/FrancisCuarto/OrbitKit/blob/main/docs/mcp.md)

---

## 🔔 Auto-Updates & Notifications

VGSkillFrame continuously detects newly published AI skills and updates to installed skills without blocking your terminal commands:

- **Passive Background Checks**: Uses HTTP `ETag` caching (`~/.local/state/vgskillframe/state.json`) and a detached worker so CLI commands never wait on network requests.
- **On-Demand Check**: Run `vgskillframe check` (or `vgskillframe check --json` for CI/tooling) to inspect new skills, outdated skills, and CLI version status.
- **OS Scheduler Integration**: Run `vgskillframe autoupdate enable --every 6h` to register a native `systemd` user timer (Linux), `LaunchAgent` (macOS), or `schtasks` job (Windows).
- **Safe Atomic Updates & Rollback**: `vgskillframe update --all` verifies SHA-256 checksums, creates backups in `.devdock/backups/`, extracts atomically, and rolls back automatically if verification fails.

---

## 🎮 Godot Engine Editor Plugin

VGSkillFrame lives in its own **main-screen tab** of the Godot editor, next to **2D, 3D, Script and AssetLib**.

| Page | What it shows |
|---|---|
| **Overview** | Godot version, installed skills, MCP servers, scene size, last game run (OK / crashed) and doctor status. Click any card to jump to it. |
| **AI Skills** | Searchable cards for every skill in `.agents/skills/`, with install / reinstall. |
| **MCP Servers** | Servers in `.mcp.json`, enable / disable in one click. |
| **Scene** | Live hierarchy of the edited scene (exported to `.devdock/editor_state.json` for AI agents). |
| **Blackbox** | Flight recorder: last run, crashes with `file:line`, and the inputs that led to them. |
| **Doctor** | Environment checks for your agents. |

1. Installed and enabled automatically by `vgskillframe init` (into `res://addons/vgskillframe/`).
2. Works on Godot 4.3+ (tested on 4.8).

---

## 🤖 Porting agent — Godot 3 → Godot 4

`vgskillframe port player.gd` runs an agent that drafts the Godot 4 version, checks it with the **real Godot parser**, looks up APIs in the official class reference, and can only finish through a `submit_port` tool that rejects drafts with errors. Works with Anthropic (default `claude-opus-5-5`) or any OpenAI-compatible provider, including free tiers and Ollama. It writes `player.godot4.gd` and a JSON trace of every step.

```bash
export GROQ_API_KEY=...
vgskillframe port scripts/player.gd --provider groq --model <model-id>
```

An eval compares the agent against a single prompt on 8 real Godot 3 scripts (`pnpm eval:port`).

👉 [Read the agent guide](https://github.com/FrancisCuarto/OrbitKit/blob/main/docs/agent.md)

---

## 📊 Skill Evaluations — do the skills actually help?

`packages/evals` runs each Godot 4 task twice — **without** and **with** a skill — and grades both answers automatically (forbidden/required patterns plus a real `godot --check-only` parse). The report shows the pass-rate delta per skill and the token cost.

```bash
# Free tier example (Gemini, Groq, Cerebras, Mistral, OpenRouter) or fully local with Ollama
export GROQ_API_KEY=...
pnpm --filter @devdock/evals eval -- --provider groq --model <model-id> --rpm 10 --runs 5
```

Works with **Anthropic or any OpenAI-compatible provider**, including free tiers and local models. Keys are read from environment variables only.

👉 [Read the evaluation guide](https://github.com/FrancisCuarto/OrbitKit/blob/main/docs/evals.md)

---

## 🔒 Security Architecture

- **Path Traversal Protection**: Rejects file paths containing `..`, absolute paths (`/etc/`), or escaping prefixes.
- **Zip Slip Defense**: Validates every extracted archive member against the target project directory.
- **Cryptographic Checksums**: Verifies packages with SHA-256 / SHA-512 hashes before writing to disk.
- **Restricted Directories**: Installs strictly to `res://addons/` and `.agents/skills/`.

👉 [Read the Security Policy](https://github.com/FrancisCuarto/OrbitKit/blob/main/docs/security.md)

---

## 🌳 Git Branching & Workflow

```text
feature/<name>  ───►  develop  ───►  stage  ───►  main (Production)
```

- **`main`**: Production branch deployed to Vercel and NPM.
- **`stage`**: Release candidates and pre-production staging.
- **`develop`**: Active development and integration branch.
- **`feature/*`**: Create your branch off `develop` when contributing new features.

---

## 📦 Monorepo Structure

```text
VGSkillFrame/
├── packages/
│   ├── cli/               # @francisiv/vgskillframe (CLI binary: vgskillframe)
│   ├── evals/             # Skill evaluation harness (baseline vs with-skill)
│   ├── manifest-schema/   # Zod manifest schema & security verifications
│   └── shared-types/      # Shared TypeScript types & API contracts
├── apps/
│   ├── web/               # Official Documentation & Web portal (Vite + React)
│   └── api/               # Central REST API (Express + Argon2id)
├── godot-plugin/
│   └── addons/vgskillframe/ # Godot 4 editor addon (main-screen tab), bundled into the CLI
└── docs/                  # In-depth architectural & API guides
```

---

## 🌐 Español — Resumen Rápido

**VGSkillFrame (`@francisiv/vgskillframe`)** (Videogame Skill Frame) es el ecosistema de **AI Skills**, servidores **Model Context Protocol (MCP)** y gestor de paquetes para desarrolladores de **Godot Engine 4** y **Blender 3D**. Evita que asistentes de IA (**Claude Code, Cursor, Windsurf, Antigravity**) alucinen sintaxis obsoleta de Godot 3 e integra documentación en tiempo real, panel web local (`vgskillframe ui`) y actualizaciones automáticas seguras.

- **Web oficial y documentación interactiva:** [https://vgskillframe.vercel.app](https://vgskillframe.vercel.app)
- **Instalación global:** `npm install -g @francisiv/vgskillframe`
- **Pestaña en Godot:** tras `vgskillframe init` (dentro de la carpeta de tu proyecto), aparece la pestaña **VGSkillFrame** junto a 2D, 3D, Script y AssetLib.
- **Evaluaciones:** `packages/evals` mide si cada skill mejora de verdad al modelo, con cualquier proveedor (incluidos gratuitos y locales).
- **Servidor MCP propio:** búsqueda en la documentación oficial de Godot 4 (con embeddings opcionales), validación con el parser real y estadísticas de uso (`vgskillframe mcp stats`).
- **Agente de migración:** `vgskillframe port archivo.gd` pasa un script de Godot 3 a Godot 4 y solo termina cuando el parser de Godot lo acepta.

---

## 🤝 Contributing

Contributions are welcome — new AI Skills, MCP servers, addons, docs and bug fixes!

- 📝 Read the [Contributing Guide](https://github.com/FrancisCuarto/OrbitKit/blob/main/.github/CONTRIBUTING.md)
- 🐛 [Report a bug](https://github.com/FrancisCuarto/OrbitKit/issues/new?template=bug_report.yml)
- ✨ [Request a feature](https://github.com/FrancisCuarto/OrbitKit/issues/new?template=feature_request.yml)
- 💬 [Join the discussions](https://github.com/FrancisCuarto/OrbitKit/discussions)

---

## 📄 License

Distributed under the [MIT License](https://github.com/FrancisCuarto/OrbitKit/blob/main/LICENSE).
