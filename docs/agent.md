# `vgskillframe port` — Godot 3 → Godot 4 porting agent

An AI agent that ports one GDScript file from Godot 3 to Godot 4 and **checks its own work** with the same tools the [MCP server](mcp.md) gives your coding agent.

```bash
export ANTHROPIC_API_KEY=...            # or: GEMINI_API_KEY, GROQ_API_KEY, ... (see below)
vgskillframe port scripts/player.gd     # writes scripts/player.godot4.gd
vgskillframe port scripts/player.gd --write   # replaces the file, keeps player.gd.godot3.bak
```

## How it works
The model gets four tools:

| Tool | What it does |
|---|---|
| `gdscript_check` | Godot 3 rules + the **real Godot 4 parser** (`godot --check-only`) on a full draft. |
| `godot_docs_search` | Searches the bundled official Godot 4.7 class reference. |
| `godot_class_ref` | Exact signature and description of a class or member. |
| `submit_port` | The only way to finish. The draft is checked again; if any error remains it is **rejected** with the errors and the loop continues. |

The loop stops when a submit is accepted, the model stops on its own (its last draft is graded), or after `--max-steps` turns (default 15). Every run prints each tool call, and the JSON trace (turns, tool calls, latency, tokens) is saved to `<project>/.devdock/agent-runs/` when the file is inside a Godot project.

Install Godot 4 (or set `GODOT_BIN`) for the parser half. Without it only the Godot 3 rules run, and the output says so.

## Providers
| `--provider` | Key (environment variable) | Notes |
|---|---|---|
| `anthropic` (default) | `ANTHROPIC_API_KEY` | Official SDK. Default model `claude-opus-5-5`, effort `high`, server-side refusal fallbacks enabled. |
| `gemini` | `GEMINI_API_KEY` | Free tier via Google AI Studio. |
| `groq` | `GROQ_API_KEY` | Free tier. |
| `openrouter` | `OPENROUTER_API_KEY` | Several `:free` models. |
| `mistral`, `cerebras` | `MISTRAL_API_KEY`, `CEREBRAS_API_KEY` | Free tiers. |
| `openai`, `together`, `deepseek` | `OPENAI_API_KEY`, ... | Paid. |
| `ollama`, `lmstudio` | none | Local and free. Pick a model with tool calling (for example `qwen2.5-coder`). |
| any | `--base-url <url> --key-env <VAR>` | Any OpenAI-compatible endpoint. |

Non-Anthropic providers need `--model`. Keys are only read from the environment, never from flags or files.

## Eval: does the tool loop help?
`packages/cli/evals/port-tasks/` holds 8 Godot 3 scripts (platformer player, save system, spawner with `yield`, `setget`, `Spatial` camera, `Directory` level list, `tool` TileMap painter, HUD with the `Tween` node). Each one fails in Godot 4.

```bash
pnpm --filter @francisiv/vgskillframe build
cd packages/cli && node scripts/eval-port.mjs --provider groq --model <model-id> --runs 3
```

For every task it runs a **baseline** (one prompt, no tools, the reply's code block is graded) and the **agent**, then reports the pass rate (no Godot 3 rule errors and a clean Godot 4 parse), average turns, tool calls and tokens. Raw answers go to `evals/results/` (git-ignored).

Read the numbers honestly:
- "Pass" means the script parses in Godot 4 with no Godot 3 leftovers. It does not prove the gameplay behaves the same; read the diff.
- 8 tasks × 1 run is noise; use `--runs 3` or more before quoting a difference.
- The agent costs more tokens per task. The report shows how many.

### First results (preliminary)
Gemini 3.5 Flash (free tier), 1 run per task, 2026-12-10. The free tier allows 20 requests per model per day, so only 4 of the 8 tasks fit:

| Task | Baseline (one prompt) | Agent | Agent turns / tool calls | Tokens baseline → agent |
|---|---|---|---|---|
| `health.gd` (`setget`, signals) | pass | pass | 3 / 3 | 281 → 3,714 |
| `enemy_spawner.gd` (`yield`, `instance()`, string `connect`) | pass | pass | 3 / 3 | 385 → 4,582 |
| `hud.gd` (`Tween` node, `OS.window_fullscreen`) | pass | not run (request timed out) | | 417 → – |
| `save_game.gd` (`File`, `to_json`) | pass | not run (daily quota) | | 386 → – |

What this shows so far: a strong current model already ports these scripts correctly in one prompt (the baseline outputs use `create_tween()`, `@onready`, `DisplayServer`, `FileAccess`). The agent got the same result for about 10× the tokens. The tool loop should matter more for smaller or local models and for longer files, which is the next thing to measure. Four tasks and one run are far too few to quote a pass-rate difference.

Running this eval also found two client bugs, now fixed: Gemini requires each tool call's `thought_signature` to be sent back on the next turn, and a daily-quota 429 was being retried, which wasted the remaining quota.

## Code
`packages/cli/src/agent/models.ts` (providers), `packages/cli/src/agent/port.ts` (loop, tools, trace), tests in `src/__tests__/portAgent.test.ts` (a scripted model, no network).
