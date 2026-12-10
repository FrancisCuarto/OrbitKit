# @devdock/evals — do the skills actually help?

Runs the same Godot 4 task twice — **baseline** (no skill) and **with-skill** (the skill's `SKILL.md` as system prompt) — grades both answers automatically and reports the difference in pass rate and token cost.

```bash
# Anthropic (default)
export ANTHROPIC_API_KEY=...
pnpm --filter @devdock/evals eval -- --runs 5

# Free tiers: slow down to the provider's rate limit with --rpm
export GEMINI_API_KEY=...
pnpm --filter @devdock/evals eval -- --provider gemini --model <model-id> --rpm 10

# 100% local and free, no key (Ollama must be running)
pnpm --filter @devdock/evals eval -- --provider ollama --model <pulled-model>

# Any other OpenAI-compatible server
export MY_KEY=...
pnpm --filter @devdock/evals eval -- --provider custom --base-url https://host/v1 --key-env MY_KEY --model <id>

pnpm --filter @devdock/evals eval -- --dry-run   # offline pipeline check, proves nothing about any model
```

## Providers
`anthropic` plus anything that speaks the OpenAI `/chat/completions` dialect. Built-in presets (endpoint + env var name):

| Provider | Env var | Cost |
|---|---|---|
| `gemini` | `GEMINI_API_KEY` | free tier (Google AI Studio) |
| `groq` | `GROQ_API_KEY` | free tier |
| `cerebras` | `CEREBRAS_API_KEY` | free tier |
| `mistral` | `MISTRAL_API_KEY` | free experimentation tier |
| `openrouter` | `OPENROUTER_API_KEY` | some models are `:free` |
| `ollama`, `lmstudio` | none | local, free |
| `openai`, `together`, `deepseek` | `OPENAI_API_KEY`, `TOGETHER_API_KEY`, `DEEPSEEK_API_KEY` | paid |

Notes:
- Keys are read **only from environment variables**, never from flags (shell history) and never written to results.
- Model ids and free-tier limits change often, so `--model` is required and presets only store endpoints. Check the provider's docs.
- Free tiers rate-limit hard: use `--rpm`, lower `--concurrency`, and expect 429s to be retried automatically (`Retry-After` is honored).
- Small or local models will score lower and are noisier; compare baseline vs with-skill **within the same model**, never across models.
- Reasoning models: `<think>` blocks are stripped before grading; raise `--max-tokens` if answers get cut off.
- Unsupported params (`temperature`, `max_tokens`) are detected and adapted automatically.

Results land in `results/latest.md` (committed, human-readable) and `results/<date>-<model>.json` (raw answers, git-ignored).

## How grading works
Each task in `tasks/*.json` lists deterministic checks:

| Check | Meaning |
|---|---|
| `forbidden` | regex that must **not** appear in the code (e.g. Godot 3 `yield`, `TileMap`). Comments are stripped first. |
| `required` | regex that must appear (e.g. `await`, `@export`). |
| `godot-parse` | the code must parse under `godot --headless --check-only`. Skipped, never silently passed, if no Godot binary is found (`--godot` or `$GODOT_BIN`). |

A run passes only if **no** check fails and **at least one** was actually evaluated. API errors are reported separately and excluded from rates.

Prompts deliberately never mention the rule being tested — otherwise the baseline would pass trivially.

## Known limits (read before quoting numbers)
- Pattern checks measure *adherence to the skill's conventions*, not that the game logic is correct. `godot-parse` catches syntax/type errors only.
- `temperature: 0` with `--runs 1` is a single sample. Use `--runs 5` or more before claiming a delta.
- 10 tasks / 3 skills is a seed set; the other skills have no evals yet.
- Regexes can be gamed or miss valid alternatives — when a result looks surprising, read the raw JSON output first.

## Adding a task
Create `tasks/<id>.json` with `id`, `title`, `skill` (a folder under `/skills`), `prompt`, `checks`. `pnpm test` validates every task file.
