#!/usr/bin/env node
// Retrieval eval for godot_docs_search. Run after `pnpm build`:
//   node scripts/eval-docs-search.mjs [--split dev|test|all] [--misses]
//   node scripts/eval-docs-search.mjs --embed transformers:Xenova/bge-small-en-v1.5   # adds rerank + hybrid rows
// --embed takes the same values as VGSF_EMBEDDINGS (see docs/mcp.md).
import { getGodotDocs } from '../dist/mcp/godotDocs.js';
import { evaluateRetrieval, evaluateRetrievalAsync, formatMetrics, loadRetrievalQueries } from '../dist/mcp/docsEval.js';
import { DocsVectorStore, embedderFromEnv, hybridSearch } from '../dist/mcp/embeddings.js';

const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const split = opt('--split') ?? 'all';
const showMisses = args.includes('--misses');
const embedSpec = opt('--embed');

const t0 = performance.now();
const index = getGodotDocs();
const loadMs = performance.now() - t0;
const queries = loadRetrievalQueries();
const splits = split === 'all' ? ['dev', 'test'] : [split];

console.log(`Godot ${index.version} class reference: ${index.entries.length} entries, index built in ${loadMs.toFixed(0)} ms\n`);

const print = (label, m) => {
  console.log(formatMetrics(label, m));
  if (showMisses) for (const x of m.misses) console.log(`   miss: "${x.q}"\n         want ${x.expect.join(' | ')}\n         got  ${x.got.join(', ')}`);
};

for (const s of splits) print(`bm25   ${s}`, evaluateRetrieval(index, queries.filter((q) => q.split === s)));

if (embedSpec) {
  const embedder = embedderFromEnv({ ...process.env, VGSF_EMBEDDINGS: embedSpec });
  // Rerank: a throwaway store that never sees the full index, so only BM25 candidates are embedded.
  const rerankStore = new DocsVectorStore(index, embedder, '/nonexistent-vgsf-cache');
  rerankStore.save = () => {};
  for (const s of splits) {
    const m = await evaluateRetrievalAsync(queries.filter((q) => q.split === s), async (q) => (await hybridSearch(index, rerankStore, q, { limit: 10 })).map((h) => h.id));
    print(`rerank ${s}`, m);
  }
  const store = new DocsVectorStore(index, embedder);
  if (!store.complete) {
    const t1 = performance.now();
    await store.buildFull((done, total) => process.stderr.write(`\r  embedding ${done}/${total}`));
    process.stderr.write(`\r  embedded ${index.entries.length} entries in ${((performance.now() - t1) / 1000).toFixed(0)} s\n`);
  }
  for (const s of splits) {
    const m = await evaluateRetrievalAsync(queries.filter((q) => q.split === s), async (q) => (await hybridSearch(index, store, q, { limit: 10 })).map((h) => h.id));
    print(`hybrid ${s}`, m);
  }
  for (const s of splits) {
    const m = await evaluateRetrievalAsync(queries.filter((q) => q.split === s), async (q) => {
      const [v] = await embedder.embed([q], 'query');
      return store.nearest(v, 10).map(({ doc }) => {
        const e = index.entries[doc];
        return e.k === 'class' ? e.c : `${e.c}.${e.n}`;
      });
    });
    print(`vector ${s}`, m);
  }
  console.log(`\nembedder: ${embedder.id}`);
}
