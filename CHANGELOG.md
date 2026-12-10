# Changelog

## 0.11.1 — 2026-12-10

### Fixed
- `port` with Gemini: tool calls now echo Gemini's `thought_signature` back, which the API requires on the next turn (it returned HTTP 400 after the first tool call).
- `port` no longer retries a daily-quota 429 (it used up the rest of the free-tier quota); it stops with a clear message. Timeouts and connection resets are now retried.

### Added
- First eval results for `port` in [docs/agent.md](docs/agent.md#first-results-preliminary) (Gemini 3.5 Flash, 4 tasks, preliminary).

## 0.11.0 — 2026-12-10

### Added
- **`vgskillframe port <file>`**: an agent that ports a Godot 3 script to Godot 4. It checks drafts with the Godot 3 rules, the real Godot parser and the class reference, and can only finish through `submit_port`, which rejects drafts with errors. Anthropic (official SDK, `claude-opus-5-5`) or any OpenAI-compatible provider, including free tiers and Ollama. Writes a JSON trace per run. Eval with 8 Godot 3 scripts, baseline vs agent (`pnpm eval:port`). See [docs/agent.md](docs/agent.md).
- **MCP usage stats**: every tool call is logged locally to `.devdock/mcp-usage.jsonl`. `vgskillframe mcp stats` shows calls, errors, latency, clients, top and zero-result docs searches. The Godot tab's MCP page shows an "Agent tool usage" card. `VGSF_MCP_LOG=0` disables logging.
- **Optional semantic docs search**: `VGSF_EMBEDDINGS` (Ollama, OpenAI, Gemini, Mistral, any OpenAI-compatible endpoint, or transformers.js) adds a vector ranker fused with BM25 via RRF. `vgskillframe docs index` builds the full index. Measured on the test split: MRR 0.696 → 0.726 and R@1 56% → 60%, but R@5 96% → 92%, so BM25 stays the default.
- `vgskillframe docs search|ref|index` to use the class reference from the terminal.

## 0.10.0 — 2026-12-10

### Added
- MCP tools `godot_docs_search` and `godot_class_ref` over the official Godot 4.7.2 class reference, bundled in the package (works offline). Godot 3 names in queries are flagged with their Godot 4 replacement.
- Retrieval eval for docs search (`pnpm eval:docs`): 50 queries split dev/test. On the held-out test split, R@5 went from 68% (plain BM25) to 96%, MRR from 0.531 to 0.696. See [docs/mcp.md](docs/mcp.md#retrieval-eval).

## 0.9.0 — 2026-12-10

### Added
- **VGSkillFrame MCP server** built into the CLI: `vgskillframe mcp serve`. Read-only tools `godot_project_info`, `godot_scene_tree`, `gdscript_check` (Godot 3 → 4 rules plus the real Godot parser), `godot_editor_state` and `godot_last_crash`. See [docs/mcp.md](docs/mcp.md).

### Changed
- `vgskillframe init` configures the `vgskillframe` MCP server in `.mcp.json`. `mcp list` now shows `vgskillframe` and `ctx7`.

### Fixed
- Removed `godot-lsp`, `godot-engine-bridge`, `godot-docs`, `godot-scene-inspector` and `godot-gut-runner` from the MCP catalog. They pointed at `@devdock/mcp-*` packages that were never published, so agents failed to start them. `init` and `mcp add` remove those entries from existing `.mcp.json` files.

## 0.8.0 — 2026-12-10

### Added
- **Godot editor tab**: the VGSkillFrame dashboard is now a main-screen tab next to 2D, 3D, Script and AssetLib, with Overview, AI Skills, MCP Servers, Scene, Blackbox and Doctor pages.
- **Blackbox page** in the editor: last game run, crashes with `file:line`, and recent input events.
- **Skill evaluation harness** (`packages/evals`): measures pass-rate delta with vs without each skill, graded by patterns and a headless Godot parse. Works with Anthropic and any OpenAI-compatible provider, including free tiers (Gemini, Groq, Cerebras, Mistral, OpenRouter) and local models (Ollama, LM Studio). See [docs/evals.md](docs/evals.md).
- `vgskillframe init --create-project` to explicitly create a new Godot project.

### Changed
- `vgskillframe init` installs the real addon from `godot-plugin/addons/vgskillframe` (bundled at build time) instead of a hand-written copy, and replaces the addon folder cleanly on reinstall.
- Website: self-hosted fonts, PWA service worker, long-term asset caching and lighter animations (Lighthouse performance 94 → 98–99).

### Fixed
- `init` (CLI and the web dashboard's Init button) no longer creates a `project.godot` in arbitrary folders. Run from the home folder, this made Godot's launcher fail with "no main scene defined" instead of opening the editor. It now refuses folders without `project.godot` and always refuses the home folder and filesystem root.
- The editor tab refreshes correctly on Godot 4.8, where main-screen panels are wrapped in a dock.
