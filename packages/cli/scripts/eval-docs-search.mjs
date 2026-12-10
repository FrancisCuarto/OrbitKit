#!/usr/bin/env node
// Retrieval eval for godot_docs_search. Run after `pnpm build`:
//   node scripts/eval-docs-search.mjs [--split dev|test|all] [--misses]
import { getGodotDocs } from '../dist/mcp/godotDocs.js';
import { evaluateRetrieval, formatMetrics, loadRetrievalQueries } from '../dist/mcp/docsEval.js';

const args = process.argv.slice(2);
const split = args.includes('--split') ? args[args.indexOf('--split') + 1] : 'all';
const showMisses = args.includes('--misses');

const t0 = performance.now();
const index = getGodotDocs();
const loadMs = performance.now() - t0;
const queries = loadRetrievalQueries();

console.log(`Godot ${index.version} class reference: ${index.entries.length} entries, index built in ${loadMs.toFixed(0)} ms\n`);
for (const s of split === 'all' ? ['dev', 'test'] : [split]) {
  const m = evaluateRetrieval(index, queries.filter((q) => q.split === s));
  console.log(formatMetrics(s, m));
  if (showMisses) {
    for (const x of m.misses) console.log(`   miss: "${x.q}"\n         want ${x.expect.join(' | ')}\n         got  ${x.got.join(', ')}`);
  }
}
