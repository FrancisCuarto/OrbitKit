# @devdock/evals — do the skills actually help?

Runs the same Godot 4 task twice — **baseline** (no skill) and **with-skill** (the skill's `SKILL.md` as system prompt) — grades both answers automatically and reports the difference in pass rate and token cost.

```bash
export ANTHROPIC_API_KEY=sk-ant-...        # your own key; never stored or logged
pnpm --filter @devdock/evals eval -- --runs 5
pnpm --filter @devdock/evals eval -- --skill godot4-syntax-guardian --model claude-opus-5-5
pnpm --filter @devdock/evals eval -- --dry-run   # offline pipeline check, proves nothing about any model
```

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
