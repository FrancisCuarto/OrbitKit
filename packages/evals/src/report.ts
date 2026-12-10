import type { Condition, RunResult } from './types.js';

interface Cell { passed: number; total: number; errors: number; inTok: number; outTok: number }

const empty = (): Cell => ({ passed: 0, total: 0, errors: 0, inTok: 0, outTok: 0 });

function add(c: Cell, r: RunResult) {
  // API/infra errors are excluded from the pass rate so an outage never looks like a model failure.
  if (r.error) { c.errors++; return; }
  c.total++;
  if (r.passed) c.passed++;
  c.inTok += r.usage.inputTokens;
  c.outTok += r.usage.outputTokens;
}

const pct = (c: Cell) => (c.total ? (100 * c.passed) / c.total : NaN);
const fmt = (n: number) => (Number.isNaN(n) ? 'n/a' : `${n.toFixed(0)}%`);
const delta = (a: number, b: number) =>
  Number.isNaN(a) || Number.isNaN(b) ? 'n/a' : `${b - a >= 0 ? '+' : ''}${(b - a).toFixed(0)} pp`;
const avg = (n: number, d: number) => (d ? Math.round(n / d).toString() : 'n/a');

export interface Summary { bySkill: Map<string, Record<Condition, Cell>>; byTask: Map<string, Record<Condition, Cell>>; }

export function summarize(results: RunResult[]): Summary {
  const mk = () => ({ baseline: empty(), 'with-skill': empty() }) as Record<Condition, Cell>;
  const bySkill = new Map<string, Record<Condition, Cell>>();
  const byTask = new Map<string, Record<Condition, Cell>>();
  for (const r of results) {
    if (!bySkill.has(r.skill)) bySkill.set(r.skill, mk());
    if (!byTask.has(r.taskId)) byTask.set(r.taskId, mk());
    add(bySkill.get(r.skill)![r.condition], r);
    add(byTask.get(r.taskId)![r.condition], r);
  }
  return { bySkill, byTask };
}

export function renderMarkdown(results: RunResult[], meta: { provider: string; runs: number; date: string; dryRun?: boolean }): string {
  const { bySkill, byTask } = summarize(results);
  const rows = (m: Map<string, Record<Condition, Cell>>) =>
    [...m.entries()].map(([k, v]) => {
      const b = pct(v.baseline), s = pct(v['with-skill']);
      return `| \`${k}\` | ${fmt(b)} (${v.baseline.passed}/${v.baseline.total}) | ${fmt(s)} (${v['with-skill'].passed}/${v['with-skill'].total}) | **${delta(b, s)}** | ${avg(v['with-skill'].inTok - v.baseline.inTok, v['with-skill'].total)} |`;
    }).join('\n');
  const head = '| | Baseline | With skill | Δ | Extra input tokens/run |\n|---|---|---|---|---|';
  const errors = results.filter((r) => r.error).length;
  return [
    meta.dryRun ? '> ⚠️ **DRY RUN** — synthetic answers from a mock provider. These numbers say nothing about any real model.\n' : '',
    '# Skill evaluation results',
    '',
    `Model: \`${meta.provider}\` · runs per task/condition: ${meta.runs} · ${meta.date}`,
    errors ? `\n> ${errors} run(s) failed with API errors and are excluded from the rates.\n` : '',
    '## By skill', '', head.replace('| |', '| Skill |'), rows(bySkill), '',
    '## By task', '', head.replace('| |', '| Task |'), rows(byTask), '',
    '_A run passes when no check fails and at least one check was actually evaluated. Δ is in percentage points._', ''
  ].join('\n');
}
