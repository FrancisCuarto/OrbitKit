# Skill Evaluations

> Do the skills actually make the model write better Godot 4 code? This harness measures it instead of assuming it.

## How it works
For every task in `packages/evals/tasks/`, the same prompt is sent twice:

| Condition | System prompt |
|---|---|
| **baseline** | none |
| **with-skill** | the skill's `SKILL.md` |

Both answers are graded automatically:

- **forbidden**: patterns that must not appear (e.g. Godot 3 `yield`, `TileMap`, `KinematicBody2D`). Comments are ignored.
- **required**: patterns that must appear (e.g. `await`, `@export`, `TileMapLayer`).
- **godot-parse**: the code must parse with `godot --headless --check-only`. If Godot is not installed, the check is **skipped**, never silently passed.

Prompts never mention the rule being tested; otherwise the baseline would pass trivially.

## Running it
```bash
# Anthropic (default provider)
export ANTHROPIC_API_KEY=...
pnpm --filter @devdock/evals eval -- --runs 5

# Free tiers: throttle to the provider's limit
export GEMINI_API_KEY=...
pnpm --filter @devdock/evals eval -- --provider gemini --model <model-id> --rpm 10

# Local and free, no key
pnpm --filter @devdock/evals eval -- --provider ollama --model <pulled-model>

# Any OpenAI-compatible server
pnpm --filter @devdock/evals eval -- --provider custom --base-url https://host/v1 --key-env MY_KEY --model <id>

# Offline pipeline check (synthetic, proves nothing about any model)
pnpm --filter @devdock/evals eval -- --dry-run
```

Useful flags: `--skill <id>`, `--task <id>`, `--runs <n>`, `--concurrency <n>`, `--max-tokens <n>`, `--godot <path>`.

## Providers
| Provider | Env var | Cost |
|---|---|---|
| `anthropic` | `ANTHROPIC_API_KEY` | paid |
| `gemini` | `GEMINI_API_KEY` | free tier |
| `groq` | `GROQ_API_KEY` | free tier |
| `cerebras` | `CEREBRAS_API_KEY` | free tier |
| `mistral` | `MISTRAL_API_KEY` | free experimentation tier |
| `openrouter` | `OPENROUTER_API_KEY` | some `:free` models |
| `ollama`, `lmstudio` | none | local |
| `openai`, `together`, `deepseek` | `OPENAI_API_KEY`, `TOGETHER_API_KEY`, `DEEPSEEK_API_KEY` | paid |

- Keys are read **only** from environment variables, never from CLI flags, and never written to results.
- Model ids and free-tier limits change often: `--model` is required for non-Anthropic providers.
- 429 responses are retried automatically, honoring `Retry-After`.
- Models that reject `temperature` or `max_tokens` are adapted automatically; `<think>` blocks are stripped before grading.

## Results
- `packages/evals/results/latest.md`: the last report (pass rate per skill and task, delta in percentage points, extra input tokens).
- `packages/evals/results/<date>-<provider>-<model>.md|.json`: one file per run; the JSON includes every raw answer.

## Reading the numbers honestly
- Pattern checks measure **adherence to the skill's conventions**, not that the game logic is correct.
- A single sample is noise: use `--runs 5` or more before quoting a delta.
- Compare baseline vs with-skill **within the same model**, never across models.
- API errors are reported separately and excluded from pass rates.
- The seed set covers 3 skills (10 tasks). Adding a task is one JSON file; `pnpm test` validates it.

See [`packages/evals/README.md`](../packages/evals/README.md) for the task format.

## Related: docs retrieval eval
The MCP server's `godot_docs_search` has its own retrieval eval (recall@k and MRR on a held-out query split). See [mcp.md](mcp.md#retrieval-eval).
