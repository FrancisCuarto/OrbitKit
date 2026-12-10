#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { runEvals, loadTasks } from './runner.js';
import { renderMarkdown } from './report.js';
import { MockProvider, PRESETS, createProvider } from './providers.js';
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
  --provider <name>   anthropic (default) | ${Object.keys(PRESETS).join(' | ')}
  --model <id>        Model id (default for anthropic: claude-sonnet-5-5; required for other providers)
  --base-url <url>    Any OpenAI-compatible endpoint (use with --provider custom)
  --key-env <NAME>    Env var that holds the API key (default depends on provider)
  --rpm <n>           Cap requests per minute — set this for free tiers (e.g. 10)
  --max-tokens <n>    Output cap per answer (default 2048; raise for reasoning models)
  --runs <n>          Samples per task and condition (default: 1)
  --skill <id>        Only tasks for this skill
  --task <id>         Only this task
  --concurrency <n>   Parallel requests (default: 4)
  --godot <path>      Godot binary for compile checks (default: $GODOT_BIN or "godot")
  --dry-run           Use a mock provider: validates the pipeline, costs nothing, proves nothing
Keys are read from environment variables only (ANTHROPIC_API_KEY, GEMINI_API_KEY, GROQ_API_KEY, ...), never from flags.
Free options: ${Object.entries(PRESETS).filter(([, v]) => /free/.test(v.note)).map(([k]) => k).join(', ')}.`);
    return;
  }

  let tasks = await loadTasks(path.join(root, 'tasks'));
  if (typeof args.skill === 'string') tasks = tasks.filter((t) => t.skill === args.skill);
  if (typeof args.task === 'string') tasks = tasks.filter((t) => t.id === args.task);
  if (tasks.length === 0) throw new Error('No tasks match the given filters.');

  const dryRun = args['dry-run'] === true;
  const providerName = typeof args.provider === 'string' ? args.provider : 'anthropic';
  const model = typeof args.model === 'string' ? args.model : providerName === 'anthropic' ? 'claude-sonnet-5-5' : '';
  if (!dryRun && !model) throw new Error(`--model is required for provider "${providerName}" (model ids change often; check the provider's docs).`);
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  const provider: Provider = dryRun
    ? new MockProvider(() => 'var x = 1')
    : createProvider({
        provider: providerName, model, baseUrl: str(args['base-url']), keyEnv: str(args['key-env']),
        maxTokens: args['max-tokens'] ? Number(args['max-tokens']) : undefined,
        rpm: args.rpm ? Number(args.rpm) : undefined
      });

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
    const slug = `${providerName}-${model}`.replace(/[^a-zA-Z0-9._-]+/g, '_');
    await fs.writeFile(path.join(dir, 'latest.md'), md);
    await fs.writeFile(path.join(dir, `${date}-${slug}.md`), md);
    await fs.writeFile(path.join(dir, `${date}-${slug}.json`), JSON.stringify(results, null, 2));
    console.log(`Saved to ${path.relative(process.cwd(), dir)}/`);
  }
}

main().catch((e) => { console.error(`error: ${(e as Error).message}`); process.exit(1); });
