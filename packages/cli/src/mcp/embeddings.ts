import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DocEntry, GodotDocsIndex, SearchHit, SearchOptions } from './godotDocs.js';

/**
 * Optional semantic layer for godot_docs_search. Off unless VGSF_EMBEDDINGS is set:
 *   VGSF_EMBEDDINGS=ollama[:model]            local Ollama (default nomic-embed-text), free
 *   VGSF_EMBEDDINGS=openai[:model]            OPENAI_API_KEY (default text-embedding-3-small)
 *   VGSF_EMBEDDINGS=gemini[:model]            GEMINI_API_KEY (default gemini-embedding-001)
 *   VGSF_EMBEDDINGS=mistral[:model]           MISTRAL_API_KEY (default mistral-embed)
 *   VGSF_EMBEDDINGS=openai-compatible:model   VGSF_EMBEDDINGS_BASE_URL (+ VGSF_EMBEDDINGS_API_KEY)
 *   VGSF_EMBEDDINGS=transformers[:model]      in-process, needs @huggingface/transformers installed
 * API keys are read from the environment only.
 */
export interface Embedder {
  /** Stable id used for the cache file, e.g. "ollama-nomic-embed-text". */
  id: string;
  embed(texts: string[], kind: 'query' | 'document'): Promise<Float32Array[]>;
}

interface HttpPreset {
  baseUrl: string;
  keyEnv?: string;
  model: string;
}

const PRESETS: Record<string, HttpPreset> = {
  openai: { baseUrl: 'https://api.openai.com/v1', keyEnv: 'OPENAI_API_KEY', model: 'text-embedding-3-small' },
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', keyEnv: 'GEMINI_API_KEY', model: 'gemini-embedding-001' },
  mistral: { baseUrl: 'https://api.mistral.ai/v1', keyEnv: 'MISTRAL_API_KEY', model: 'mistral-embed' }
};

const normalize = (v: Float32Array): Float32Array => {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= n;
  return v;
};

class OpenAICompatibleEmbedder implements Embedder {
  readonly id: string;
  constructor(
    private readonly baseUrl: string,
    private readonly model: string,
    private readonly apiKey: string | undefined,
    name: string
  ) {
    this.id = `${name}-${model}`;
  }
  async embed(texts: string[]): Promise<Float32Array[]> {
    const out: Float32Array[] = [];
    for (let i = 0; i < texts.length; i += 96) {
      const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/embeddings`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}) },
        body: JSON.stringify({ model: this.model, input: texts.slice(i, i + 96) }),
        signal: AbortSignal.timeout(60_000)
      });
      if (!res.ok) throw new Error(`embeddings HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const json = (await res.json()) as { data: { embedding: number[]; index: number }[] };
      for (const d of json.data.sort((a, b) => a.index - b.index)) out.push(normalize(Float32Array.from(d.embedding)));
    }
    return out;
  }
}

class OllamaEmbedder implements Embedder {
  readonly id: string;
  constructor(
    private readonly model: string,
    private readonly host = process.env.OLLAMA_HOST || 'http://localhost:11434'
  ) {
    this.id = `ollama-${model}`;
  }
  async embed(texts: string[], kind: 'query' | 'document'): Promise<Float32Array[]> {
    // nomic-embed-text expects task prefixes; other models ignore them harmlessly.
    const prefix = this.model.startsWith('nomic') ? (kind === 'query' ? 'search_query: ' : 'search_document: ') : '';
    const out: Float32Array[] = [];
    for (let i = 0; i < texts.length; i += 64) {
      const res = await fetch(`${this.host.replace(/\/$/, '')}/api/embed`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: this.model, input: texts.slice(i, i + 64).map((t) => prefix + t) }),
        signal: AbortSignal.timeout(120_000)
      });
      if (!res.ok) throw new Error(`Ollama HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const json = (await res.json()) as { embeddings: number[][] };
      for (const e of json.embeddings) out.push(normalize(Float32Array.from(e)));
    }
    return out;
  }
}

class TransformersEmbedder implements Embedder {
  readonly id: string;
  private extractor: Promise<(t: string[], o: object) => Promise<{ data: Float32Array; dims: number[] }>> | null = null;
  constructor(private readonly model: string) {
    this.id = `transformers-${model.replace(/[^\w.-]+/g, '_')}`;
  }
  async embed(texts: string[], kind: 'query' | 'document'): Promise<Float32Array[]> {
    this.extractor ??= (async () => {
      const mod = '@huggingface/transformers';
      const { pipeline } = (await import(mod)) as { pipeline: (...a: unknown[]) => Promise<never> };
      return pipeline('feature-extraction', this.model, { dtype: 'q8' });
    })();
    const ex = await this.extractor;
    // BGE models retrieve better with an instruction on the query side only.
    const prefix = kind === 'query' && /bge/i.test(this.model) ? 'Represent this sentence for searching relevant passages: ' : '';
    const out: Float32Array[] = [];
    for (let i = 0; i < texts.length; i += 64) {
      const t = await ex(texts.slice(i, i + 64).map((x) => prefix + x), { pooling: /bge/i.test(this.model) ? 'cls' : 'mean', normalize: true });
      const dim = t.dims[1];
      for (let j = 0; j < t.dims[0]; j++) out.push(t.data.slice(j * dim, (j + 1) * dim));
    }
    return out;
  }
}

/** Builds the embedder described by VGSF_EMBEDDINGS, or null when semantic search is off. */
export function embedderFromEnv(env: NodeJS.ProcessEnv = process.env): Embedder | null {
  const spec = env.VGSF_EMBEDDINGS?.trim();
  if (!spec || spec === 'off' || spec === '0') return null;
  const [name, ...rest] = spec.split(':');
  const model = rest.join(':');
  if (name === 'ollama') return new OllamaEmbedder(model || 'nomic-embed-text', env.OLLAMA_HOST);
  if (name === 'transformers') return new TransformersEmbedder(model || 'Xenova/bge-small-en-v1.5');
  if (name === 'openai-compatible') {
    if (!env.VGSF_EMBEDDINGS_BASE_URL || !model) throw new Error('openai-compatible needs VGSF_EMBEDDINGS_BASE_URL and a model: VGSF_EMBEDDINGS=openai-compatible:<model>');
    return new OpenAICompatibleEmbedder(env.VGSF_EMBEDDINGS_BASE_URL, model, env.VGSF_EMBEDDINGS_API_KEY, 'custom');
  }
  const preset = PRESETS[name];
  if (!preset) throw new Error(`Unknown VGSF_EMBEDDINGS provider "${name}". Use ollama, openai, gemini, mistral, openai-compatible or transformers.`);
  const key = preset.keyEnv ? env[preset.keyEnv] : undefined;
  if (preset.keyEnv && !key) throw new Error(`VGSF_EMBEDDINGS=${name} needs ${preset.keyEnv} in the environment.`);
  return new OpenAICompatibleEmbedder(preset.baseUrl, model || preset.model, key, name);
}

/** What gets embedded for each entry: identity, signature and the first paragraph. */
export function entryText(e: DocEntry): string {
  const id = e.k === 'class' ? e.c : `${e.c}.${e.n}`;
  const para = e.d.split(/\n\s*\n|```/)[0].replace(/\s+/g, ' ').trim().slice(0, 400);
  return `${id} (${e.k}): ${e.s}. ${para}`;
}

export function cacheDir(): string {
  const base = process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache');
  return path.join(base, 'vgskillframe', 'embeddings');
}

/**
 * Vector store for docs entries. Vectors are cached on disk per embedder and docs version, so each
 * entry is embedded once. A full index (every entry) enables pure vector recall; without it,
 * only BM25 candidates are embedded and reranked.
 */
export class DocsVectorStore {
  private readonly vectors = new Map<number, Float32Array>();
  private dim = 0;
  private readonly file: string;
  private dirty = false;

  constructor(
    private readonly index: GodotDocsIndex,
    readonly embedder: Embedder,
    dir = cacheDir()
  ) {
    this.file = path.join(dir, `${embedder.id}-${index.version}.bin`);
    this.load();
  }

  get size(): number {
    return this.vectors.size;
  }

  get complete(): boolean {
    return this.vectors.size === this.index.entries.length;
  }

  /** Cache format: [u32 dim][u32 count] then count × ([u32 entry][f32 × dim]). */
  private load(): void {
    let buf: Buffer;
    try {
      buf = fs.readFileSync(this.file);
    } catch {
      return;
    }
    this.dim = buf.readUInt32LE(0);
    const count = buf.readUInt32LE(4);
    const stride = 4 + this.dim * 4;
    for (let i = 0; i < count; i++) {
      const off = 8 + i * stride;
      if (off + stride > buf.length) break;
      const vec = new Float32Array(this.dim);
      for (let j = 0; j < this.dim; j++) vec[j] = buf.readFloatLE(off + 4 + j * 4);
      this.vectors.set(buf.readUInt32LE(off), vec);
    }
  }

  save(): void {
    if (!this.dirty || !this.dim) return;
    const stride = 4 + this.dim * 4;
    const buf = Buffer.alloc(8 + this.vectors.size * stride);
    buf.writeUInt32LE(this.dim, 0);
    buf.writeUInt32LE(this.vectors.size, 4);
    let off = 8;
    for (const [id, vec] of this.vectors) {
      buf.writeUInt32LE(id, off);
      for (let j = 0; j < this.dim; j++) buf.writeFloatLE(vec[j], off + 4 + j * 4);
      off += stride;
    }
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, buf);
    this.dirty = false;
  }

  /** Embeds the given entries that are not cached yet. */
  async ensure(docIds: number[], onProgress?: (done: number, total: number) => void): Promise<void> {
    const missing = docIds.filter((d) => !this.vectors.has(d));
    for (let i = 0; i < missing.length; i += 256) {
      const batch = missing.slice(i, i + 256);
      const vecs = await this.embedder.embed(batch.map((d) => entryText(this.index.entries[d])), 'document');
      batch.forEach((d, j) => this.vectors.set(d, vecs[j]));
      this.dim = vecs[0]?.length ?? this.dim;
      this.dirty = true;
      onProgress?.(Math.min(i + 256, missing.length), missing.length);
    }
  }

  async buildFull(onProgress?: (done: number, total: number) => void): Promise<void> {
    await this.ensure(
      this.index.entries.map((_, i) => i),
      onProgress
    );
    this.save();
  }

  /** Top-k entries by cosine similarity, over cached vectors only. */
  nearest(query: Float32Array, k: number, allow?: (doc: number) => boolean): { doc: number; sim: number }[] {
    const top: { doc: number; sim: number }[] = [];
    for (const [doc, vec] of this.vectors) {
      if (allow && !allow(doc)) continue;
      let sim = 0;
      for (let j = 0; j < vec.length; j++) sim += vec[j] * query[j];
      if (top.length < k) {
        top.push({ doc, sim });
        if (top.length === k) top.sort((a, b) => b.sim - a.sim);
      } else if (sim > top[k - 1].sim) {
        top[k - 1] = { doc, sim };
        top.sort((a, b) => b.sim - a.sim);
      }
    }
    return top.sort((a, b) => b.sim - a.sim);
  }

  vector(doc: number): Float32Array | undefined {
    return this.vectors.get(doc);
  }
}

export interface HybridOptions extends SearchOptions {
  /** BM25 candidates to rerank (default 50). */
  candidates?: number;
  /** Reciprocal Rank Fusion constant (default 60). */
  rrfK?: number;
}

/**
 * Hybrid search: BM25 candidates ∪ vector neighbours (when the full index exists), fused with
 * Reciprocal Rank Fusion. RRF needs no score calibration between the two rankers.
 */
export async function hybridSearch(index: GodotDocsIndex, store: DocsVectorStore, query: string, opts: HybridOptions = {}): Promise<SearchHit[]> {
  const limit = opts.limit ?? 8;
  const K = opts.candidates ?? 50;
  const rrfK = opts.rrfK ?? 60;
  const lexical = index.search(query, { ...opts, limit: K });
  const docOf = new Map(index.entries.map((e, i) => [e, i]));
  const lexDocs = lexical.map((h) => docOf.get(h.entry)!);

  const [qvec] = await store.embedder.embed([query], 'query');
  await store.ensure(lexDocs);
  store.save();

  const chain = opts.className ? new Set(index.ancestry(opts.className)) : null;
  const kinds = opts.kinds ? new Set(opts.kinds) : null;
  const allow = chain || kinds ? (doc: number) => (!chain || chain.has(index.entries[doc].c)) && (!kinds || kinds.has(index.entries[doc].k)) : undefined;
  const semantic = store.complete
    ? store.nearest(qvec, K, allow)
    : lexDocs
        .map((doc) => {
          const v = store.vector(doc)!;
          let sim = 0;
          for (let j = 0; j < v.length; j++) sim += v[j] * qvec[j];
          return { doc, sim };
        })
        .sort((a, b) => b.sim - a.sim);

  const fused = new Map<number, number>();
  lexDocs.forEach((doc, r) => fused.set(doc, (fused.get(doc) ?? 0) + 1 / (rrfK + r + 1)));
  semantic.forEach(({ doc }, r) => fused.set(doc, (fused.get(doc) ?? 0) + 1 / (rrfK + r + 1)));

  return [...fused.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([doc, score]) => {
      const entry = index.entries[doc];
      return { id: entry.k === 'class' ? entry.c : `${entry.c}.${entry.n}`, entry, score };
    });
}
