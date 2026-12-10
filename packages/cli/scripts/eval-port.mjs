#!/usr/bin/env node
// Eval for `vgskillframe port`: does the tool loop (checker + parser + docs) beat a single prompt?
// For every Godot 3 script in evals/port-tasks/, runs:
//   baseline: one request, no tools, reply's code block is checked
//   agent:    the full tool loop
// and reports how many results pass the Godot 3 rules and the real Godot 4 parser, plus turns and tokens.
//
//   pnpm build && node scripts/eval-port.mjs --provider groq --model llama-3.3-70b-versatile [--runs 1] [--only health]
// Needs Godot on PATH or GODOT_BIN for the parser half; your API key from the provider's env var.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAgentModel } from '../dist/agent/models.js';
import { portScript } from '../dist/agent/port.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const provider = opt('--provider', 'anthropic');
const model = opt('--model');
const runs = Number(opt('--runs', '1'));
const only = opt('--only');
const modes = (opt('--modes', 'baseline,agent')).split(',');

const taskDir = path.join(here, '..', 'evals', 'port-tasks');
const tasks = fs.readdirSync(taskDir).filter((f) => f.endsWith('.gd') && (!only || f.includes(only))).sort();
const rows = [];

for (const file of tasks) {
  const source = fs.readFileSync(path.join(taskDir, file), 'utf8');
  for (const mode of modes) {
    for (let r = 0; r < runs; r++) {
      const m = createAgentModel({ provider, model, baseUrl: opt('--base-url'), keyEnv: opt('--key-env') });
      let res;
      try {
        res = await portScript(m, source, { fileName: file, noTools: mode === 'baseline', maxSteps: Number(opt('--max-steps', '15')) });
      } catch (e) {
        res = { accepted: false, steps: 0, toolCalls: 0, inputTokens: 0, outputTokens: 0, remaining: [], parserRan: false, stopReason: `error: ${e.message.slice(0, 120)}` };
      }
      rows.push({ file, mode, run: r, ...res, trace: undefined, code: res.code });
      console.log(`${res.accepted ? 'PASS' : 'FAIL'}  ${mode.padEnd(8)} ${file.padEnd(24)} turns ${String(res.steps).padStart(2)}  tools ${String(res.toolCalls).padStart(2)}  tokens ${res.inputTokens + res.outputTokens}  ${res.stopReason}${res.remaining?.length ? `  (${res.remaining.length} errors left)` : ''}`);
    }
  }
}

console.log(`\nModel: ${rows[0] ? createAgentModel({ provider, model, baseUrl: opt('--base-url'), keyEnv: opt('--key-env') }).id : '-'}   tasks: ${tasks.length}   runs: ${runs}`);
console.log('Mode      Pass rate   Avg turns   Avg tool calls   Avg tokens');
for (const mode of modes) {
  const rs = rows.filter((r) => r.mode === mode);
  if (!rs.length) continue;
  const avg = (f) => (rs.reduce((a, r) => a + f(r), 0) / rs.length).toFixed(1);
  const pass = rs.filter((r) => r.accepted).length;
  console.log(`${mode.padEnd(9)} ${`${pass}/${rs.length} (${Math.round((pass / rs.length) * 100)}%)`.padEnd(11)} ${avg((r) => r.steps).padStart(9)}   ${avg((r) => r.toolCalls).padStart(14)}   ${avg((r) => r.inputTokens + r.outputTokens).padStart(10)}`);
}
if (rows.some((r) => !r.parserRan && !String(r.stopReason).startsWith('error'))) console.log('\nNote: Godot was not found for some checks, so those only used the Godot 3 rules. Set GODOT_BIN.');

const outDir = path.join(here, '..', 'evals', 'results');
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, `port-${provider}-${(model ?? 'default').replace(/[^\w.-]+/g, '_')}-${new Date().toISOString().slice(0, 16).replace(/:/g, '')}.json`);
fs.writeFileSync(out, JSON.stringify(rows, null, 2));
console.log(`Raw results: ${path.relative(process.cwd(), out)}`);
