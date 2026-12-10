import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GodotDocsIndex } from './godotDocs.js';

export const DOCS_EVAL_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../evals/docs-retrieval.json');

export interface RetrievalQuery {
  split: 'dev' | 'test';
  q: string;
  expect: string[];
}

export interface RetrievalMetrics {
  n: number;
  /** Share of queries with an acceptable result at rank 1 / ≤5 / ≤10. */
  recallAt1: number;
  recallAt5: number;
  recallAt10: number;
  /** Mean reciprocal rank of the first acceptable result (0 when outside the top 10). */
  mrr: number;
  misses: { q: string; expect: string[]; got: string[] }[];
}

export function loadRetrievalQueries(file = DOCS_EVAL_PATH): RetrievalQuery[] {
  return (JSON.parse(fs.readFileSync(file, 'utf8')) as { queries: RetrievalQuery[] }).queries;
}

export function evaluateRetrieval(index: GodotDocsIndex, queries: RetrievalQuery[]): RetrievalMetrics {
  return score(queries.map((q) => ({ q, got: index.search(q.q, { limit: 10 }).map((h) => h.id) })));
}

/** Same metrics for any ranker, e.g. hybridSearch. */
export async function evaluateRetrievalAsync(queries: RetrievalQuery[], search: (q: string) => Promise<string[]>): Promise<RetrievalMetrics> {
  const rows: { q: RetrievalQuery; got: string[] }[] = [];
  for (const q of queries) rows.push({ q, got: (await search(q.q)).slice(0, 10) });
  return score(rows);
}

function score(rows: { q: RetrievalQuery; got: string[] }[]): RetrievalMetrics {
  let r1 = 0;
  let r5 = 0;
  let r10 = 0;
  let rr = 0;
  const misses: RetrievalMetrics['misses'] = [];
  for (const { q, got } of rows) {
    const rank = got.findIndex((id) => q.expect.includes(id)) + 1;
    if (rank === 1) r1++;
    if (rank >= 1 && rank <= 5) r5++;
    if (rank >= 1) {
      r10++;
      rr += 1 / rank;
    }
    if (rank === 0 || rank > 5) misses.push({ q: q.q, expect: q.expect, got: got.slice(0, 5) });
  }
  const n = rows.length || 1;
  return { n: rows.length, recallAt1: r1 / n, recallAt5: r5 / n, recallAt10: r10 / n, mrr: rr / n, misses };
}

export function formatMetrics(label: string, m: RetrievalMetrics): string {
  const pct = (x: number) => `${(x * 100).toFixed(0)}%`.padStart(5);
  return `${label.padEnd(12)} n=${String(m.n).padEnd(3)} R@1 ${pct(m.recallAt1)}  R@5 ${pct(m.recallAt5)}  R@10 ${pct(m.recallAt10)}  MRR ${m.mrr.toFixed(3)}`;
}
