#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { runEvals, loadTasks } from './runner.js';
import { renderMarkdown } from './report.js';
import { AnthropicProvider, MockProvider } from './providers.js';
import type { Provider } from './types.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skillsDir = path.resolve(root, '../../skills');

function parseArgs(argv: string[]) {
  const o: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) o[key] = true;
    else { o[key] = next; i++; }
  }
  return o;
}

function findGodot(explicit?: string): string | undefined {
  const candidate = explicit ?? process.env.GODOT_BIN ?? 'godot';
  const r = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
  return r.status === 0 ? candidate : undefined;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(`Usage: pnpm --filter @devdock/evals eval -- [options]
  --model <id>        Model id (default: claude-sonnet-5-5)
  --runs <n>          Samples per task and condition (default: 1)
  --skill <id>        Only tasks for this skill
  --task <id>         Only this task
  --concurrency <n>   Parallel requests (default: 4)
  --godot <path>      Godot binary for compile checks (default: $GODOT_BIN or "godot")
  --dry-run           Use a mock provider: validates the pipeline, costs nothing, proves nothing
Requires ANTHROPIC_API_KEY for real runs.`);
    return;
  }

  let tasks = await loadTasks(path.join(root, 'tasks'));
  if (typeof args.skill === 'string') tasks = tasks.filter((t) => t.skill === args.skill);
  if (typeof args.task === 'string') tasks = tasks.filter((t) => t.id === args.task);
  if (tasks.length === 0) throw new Error('No tasks match the given filters.');

  const dryRun = args['dry-run'] === true;
  const model = typeof args.model === 'string' ? args.model : 'claude-sonnet-5-5';
  let provider: Provider;
  if (dryRun) {
    provider = new MockProvider(() => 'var x = 1');
  } else {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) throw new Error('Set ANTHROPIC_API_KEY (your own key) or use --dry-run.');
    provider = new AnthropicProvider(key, model);
  }

  const godotBin = findGodot(typeof args.godot === 'string' ? args.godot : undefined);
  if (!godotBin) console.warn('! Godot binary not found: compile checks will be skipped (set --godot or GODOT_BIN).');

  const runs = Number(args.runs ?? 1);
  const results = await runEvals({
    provider, tasks, skillsDir, runs,
    concurrency: Number(args.concurrency ?? 4),
    grade: { godotBin },
    onProgress: (d, t) => process.stderr.write(`\r${d}/${t} runs`)
  });
  process.stderr.write('\n');

  const date = new Date().toISOString().slice(0, 10);
  const md = renderMarkdown(results, { provider: provider.name, runs, date, dryRun });
  console.log(md);
  if (!dryRun) {
    const dir = path.join(root, 'results');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'latest.md'), md);
    await fs.writeFile(path.join(dir, `${date}-${model}.json`), JSON.stringify(results, null, 2));
    console.log(`Saved to ${path.relative(process.cwd(), dir)}/`);
  }
}

main().catch((e) => { console.error(`error: ${(e as Error).message}`); process.exit(1); });
