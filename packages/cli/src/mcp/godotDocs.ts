import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

/** Bundled index built by scripts/build-godot-docs.mjs from the official Godot class reference. */
export const GODOT_DOCS_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data/godot-docs.json.gz');

export type EntryKind = 'class' | 'method' | 'constructor' | 'operator' | 'signal' | 'annotation' | 'property' | 'constant' | 'theme_item';

export interface DocEntry {
  /** class */
  c: string;
  k: EntryKind;
  /** name */
  n: string;
  /** signature */
  s: string;
  /** description (plain text, GDScript samples fenced) */
  d: string;
  /** deprecated */
  x?: 1;
}

export interface DocClass {
  name: string;
  inherits: string;
  brief: string;
  description: string;
  deprecated?: string;
}

interface DocsFile {
  version: string;
  source: string;
  license: string;
  classes: DocClass[];
  entries: DocEntry[];
}

export interface SearchHit {
  id: string;
  entry: DocEntry;
  score: number;
}

export interface SearchOptions {
  limit?: number;
  /** Restrict to this class and the classes it inherits from. */
  className?: string;
  kinds?: EntryKind[];
}

/** Godot 3 names agents still reach for → their Godot 4 equivalents (query expansion + a note in results). */
export const GODOT3_ALIASES: Record<string, string> = {
  kinematicbody2d: 'CharacterBody2D',
  kinematicbody: 'CharacterBody3D',
  spatial: 'Node3D',
  file: 'FileAccess',
  directory: 'DirAccess',
  tilemap: 'TileMapLayer',
  instance: 'instantiate',
  yield: 'await',
  idle_frame: 'process_frame',
  rand_range: 'randf_range',
  deg2rad: 'deg_to_rad',
  rad2deg: 'rad_to_deg',
  change_scene: 'change_scene_to_file',
  poolstringarray: 'PackedStringArray',
  poolvector2array: 'PackedVector2Array',
  poolintarray: 'PackedInt32Array',
  poolbytearray: 'PackedByteArray',
  particles2d: 'GPUParticles2D',
  particles: 'GPUParticles3D',
  navigation2d: 'NavigationAgent2D',
  visibilitynotifier2d: 'VisibleOnScreenNotifier2D',
  position2d: 'Marker2D',
  position3d: 'Marker3D',
  get_world: 'get_world_3d',
  set_cellv: 'set_cell',
  linear_interpolate: 'lerp',
  stepify: 'snapped',
  to_json: 'stringify',
  parse_json: 'parse_string',
  onready: '@onready',
  export: '@export',
  remote: '@rpc',
  rpc_unreliable: '@rpc'
};

/** Everyday words → the term the Godot reference uses. Kept small and generic (no per-query entries). */
export const SYNONYMS: Record<string, string[]> = {
  ground: ['floor'],
  wait: ['await'],
  delay: ['timer', 'timeout'],
  remove: ['free'],
  delete: ['free'],
  destroy: ['free'],
  spawn: ['instantiate'],
  sound: ['audio'],
  music: ['audio'],
  random: ['rand'],
  interpolation: ['lerp'],
  interpolate: ['lerp'],
  tile: ['cell'],
  settings: ['config'],
  frame: ['process'],
  setting: ['config']
};

const STEMMED_SYNONYMS = new Map<string, string[]>();

const STOPWORDS = new Set(
  'a an the to of in on for and or with by is it how do does i my me we you can should when what which from into at as be this that use using way than then its there their after before about'.split(' ')
);

/** Light English stemmer: enough to match enters/entered/entering and files/file. */
export function stem(t: string): string {
  let s = t;
  if (s.length > 5 && s.endsWith('ing')) s = s.slice(0, -3);
  else if (s.length > 4 && s.endsWith('ed')) s = s.slice(0, -2);
  else if (s.length > 4 && s.endsWith('ies')) s = s.slice(0, -3) + 'y';
  else if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1);
  // pause/paused/pauses all end up as "paus".
  if (s.length > 3 && s.endsWith('e')) s = s.slice(0, -1);
  return s;
}

for (const [k, v] of Object.entries(SYNONYMS)) STEMMED_SYNONYMS.set(stem(k), v.map(stem));

/** Splits identifiers (snake_case, CamelCase, Vector2D) and prose into stemmed terms; keeps whole identifiers too. */
export function tokenize(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.match(/@?[A-Za-z0-9_]+/g) ?? []) {
    const whole = raw.toLowerCase();
    const parts = raw
      .replace(/^@/, '')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .replace(/([a-zA-Z])(\d)/g, '$1 $2') // Body2D → Body 2D
      .replace(/(\d)([A-Z][a-z])/g, '$1 $2') // Int32Array → Int32 Array
      .split(/[_\s]+/)
      .map((p) => p.toLowerCase())
      .filter(Boolean);
    if (parts.length > 1 || whole.startsWith('@')) out.push(whole);
    for (const p of parts) if (!STOPWORDS.has(p)) out.push(stem(p));
  }
  return out;
}

const FIELD_WEIGHTS = { name: 3, cls: 1.5, sig: 1, desc: 1 };
const KIND_PRIOR: Record<EntryKind, number> = {
  class: 1,
  method: 1,
  property: 1,
  signal: 1,
  annotation: 1,
  constructor: 0.8,
  operator: 0.8,
  constant: 0.7,
  theme_item: 0.6
};
const K1 = 1.2;
const B = 0.75;

export class GodotDocsIndex {
  readonly version: string;
  readonly entries: DocEntry[];
  private readonly classes = new Map<string, DocClass>();
  private readonly classByLower = new Map<string, string>();
  private readonly postings = new Map<string, { doc: number; tf: number }[]>();
  private readonly docLen: Float64Array;
  private readonly avgLen: number;
  /** Stemmed name parts per entry, for the name-coverage bonus. */
  private readonly nameParts: string[][];
  /** How often the reference itself mentions each class / member name: a PageRank-like popularity signal. */
  private readonly classRefs = new Map<string, number>();
  private readonly memberRefs = new Map<string, number>();

  constructor(data: DocsFile) {
    this.version = data.version;
    this.entries = data.entries;
    for (const c of data.classes) {
      this.classes.set(c.name, c);
      this.classByLower.set(c.name.toLowerCase(), c.name);
    }
    this.docLen = new Float64Array(this.entries.length);
    this.nameParts = this.entries.map((e) => [...new Set(tokenize(e.k === 'class' ? e.c : e.n).filter((t) => !t.includes('_')))]);
    for (const e of this.entries) {
      for (const m of e.d.matchAll(/`([A-Za-z_@][A-Za-z0-9_.]*)(\(\))?`|\b([A-Z][A-Za-z0-9]+)\b/g)) {
        if (m[3]) {
          if (this.classes.has(m[3])) this.classRefs.set(m[3], (this.classRefs.get(m[3]) ?? 0) + 1);
        } else {
          const name = m[1].split('.').pop()!;
          this.memberRefs.set(name, (this.memberRefs.get(name) ?? 0) + 1);
        }
      }
    }
    let total = 0;
    this.entries.forEach((e, i) => {
      const tf = new Map<string, number>();
      const add = (tokens: string[], w: number) => {
        for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + w);
      };
      add(tokenize(e.k === 'class' ? e.c : e.n), FIELD_WEIGHTS.name);
      if (e.k !== 'class') add(tokenize(e.c), FIELD_WEIGHTS.cls);
      add(tokenize(e.s), FIELD_WEIGHTS.sig);
      // Class entries are indexed with the full class description, not just the one-line brief.
      const body = e.k === 'class' ? `${e.d}\n${this.classes.get(e.c)?.description ?? ''}` : e.d;
      add(tokenize(body.replace(/```[\s\S]*?```/g, ' ')), FIELD_WEIGHTS.desc);
      let len = 0;
      for (const [t, f] of tf) {
        len += f;
        let list = this.postings.get(t);
        if (!list) this.postings.set(t, (list = []));
        list.push({ doc: i, tf: f });
      }
      this.docLen[i] = len;
      total += len;
    });
    this.avgLen = total / Math.max(1, this.entries.length);
  }

  static load(file = GODOT_DOCS_PATH): GodotDocsIndex {
    return new GodotDocsIndex(JSON.parse(gunzipSync(fs.readFileSync(file)).toString('utf8')) as DocsFile);
  }

  static id(e: DocEntry): string {
    return e.k === 'class' ? e.c : `${e.c}.${e.n}`;
  }

  getClass(name: string): DocClass | undefined {
    const real = this.classByLower.get(name.toLowerCase());
    return real ? this.classes.get(real) : undefined;
  }

  /** The class followed by its ancestors, e.g. CharacterBody2D → PhysicsBody2D → … → Object. */
  ancestry(name: string): string[] {
    const chain: string[] = [];
    let cur = this.getClass(name);
    while (cur && !chain.includes(cur.name)) {
      chain.push(cur.name);
      cur = cur.inherits ? this.classes.get(cur.inherits) : undefined;
    }
    return chain;
  }

  /** Godot 3 names found in the query, with their Godot 4 replacement. */
  godot3Notes(query: string): { from: string; to: string }[] {
    const notes: { from: string; to: string }[] = [];
    for (const raw of query.match(/@?[A-Za-z0-9_]+/g) ?? []) {
      const key = raw.toLowerCase();
      const to = GODOT3_ALIASES[key];
      if (!to || this.classByLower.has(key) || notes.some((n) => n.from === raw)) continue;
      // Plain English words ("file", "spatial") only count as Godot 3 class names when written as one ("File").
      const looksLikeCode = /[A-Z_0-9@]/.test(raw) || key === 'yield' || key === 'onready' || key === 'setget';
      const classAlias = /^[A-Z]/.test(to);
      if (classAlias && !/^[A-Z]/.test(raw)) continue;
      if (!classAlias && !looksLikeCode && !/^@/.test(to) && !/^[a-z_]+$/.test(to)) continue;
      notes.push({ from: raw, to });
    }
    return notes;
  }

  /** Godot 3 notes worth showing to the user: identifiers, not English words that merely expand the query. */
  notesFor(query: string) {
    return this.godot3Notes(query).filter((n) => /[A-Z_0-9]/.test(n.from) || ['yield', 'onready', 'setget'].includes(n.from));
  }

  search(query: string, opts: SearchOptions = {}): SearchHit[] {
    const limit = opts.limit ?? 8;
    const notes = this.godot3Notes(query);
    const expanded = notes.reduce((q, n) => `${q} ${n.to}`, query);
    const terms = tokenize(expanded);
    if (!terms.length) return [];

    const allowedClasses = opts.className ? new Set(this.ancestry(opts.className)) : null;
    const kinds = opts.kinds ? new Set(opts.kinds) : null;
    // Classes named in the query ("CharacterBody3D velocity") pull their members up.
    const mentioned = new Set(
      (expanded.match(/@?[A-Za-z0-9_]+/g) ?? []).map((w) => this.classByLower.get(w.toLowerCase())).filter((c): c is string => !!c)
    );
    const mentionsEditor = /\beditor\b/i.test(query);
    const mentionsSettings = /project ?settings?/i.test(query);
    for (const t of [...terms]) for (const syn of STEMMED_SYNONYMS.get(t) ?? []) terms.push(syn);
    const termSet = new Set(terms);
    // Abbreviations in names (deg_to_rad, pos, dir) match query words by prefix, for the coverage bonus only.
    const prefixes = [...termSet].filter((t) => t.length >= 3 && !t.includes('_'));

    const scores = new Map<number, number>();
    const N = this.entries.length;
    for (const t of termSet) {
      const list = this.postings.get(t);
      if (!list) continue;
      const idf = Math.log(1 + (N - list.length + 0.5) / (list.length + 0.5));
      for (const { doc, tf } of list) {
        const norm = tf * (K1 + 1) / (tf + K1 * (1 - B + (B * this.docLen[doc]) / this.avgLen));
        scores.set(doc, (scores.get(doc) ?? 0) + idf * norm);
      }
    }

    const hits: SearchHit[] = [];
    for (const [doc, raw] of scores) {
      const e = this.entries[doc];
      if (allowedClasses && !allowedClasses.has(e.c)) continue;
      if (kinds && !kinds.has(e.k)) continue;
      let score = raw * KIND_PRIOR[e.k];
      if (e.x) score *= 0.5;
      if (!mentionsEditor && /^Editor|^ScriptEditor/.test(e.c)) score *= 0.7;
      if (!mentionsSettings && e.c === 'ProjectSettings') score *= 0.6;
      if (mentioned.has(e.c)) score *= 1.5;
      // Name coverage: prefer is_action_just_pressed over is_action_just_pressed_by_event for the same words.
      const parts = this.nameParts[doc];
      if (parts.length) score *= 1 + 0.5 * (parts.filter((p) => termSet.has(p) || prefixes.some((q) => q.startsWith(p) || p.startsWith(q))).length / parts.length);
      // Popularity: classes and members the reference itself links to often are the ones people use.
      score *= 1 + 0.1 * Math.log1p(this.classRefs.get(e.c) ?? 0);
      if (e.k !== 'class') score *= 1 + 0.1 * Math.log1p(this.memberRefs.get(e.n) ?? 0);
      hits.push({ id: GodotDocsIndex.id(e), entry: e, score });
    }
    hits.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    return hits.slice(0, limit);
  }

  /** Whether an entry passes the class / kind filters of a search. */
  allowed(e: DocEntry, opts: SearchOptions): boolean {
    if (opts.className && !this.ancestry(opts.className).includes(e.c)) return false;
    if (opts.kinds && !opts.kinds.includes(e.k)) return false;
    return true;
  }

  /** Members of a class, optionally including inherited ones. */
  members(className: string, inherited = false): DocEntry[] {
    const chain = inherited ? this.ancestry(className) : this.ancestry(className).slice(0, 1);
    const set = new Set(chain);
    return this.entries.filter((e) => e.k !== 'class' && set.has(e.c));
  }

  /** Class names closest to a misspelled or Godot 3 name. */
  suggestClasses(name: string, max = 5): string[] {
    const alias = GODOT3_ALIASES[name.toLowerCase()];
    if (alias && this.classes.has(alias)) return [alias];
    const q = name.toLowerCase();
    return [...this.classes.keys()]
      .map((c) => ({ c, d: editDistance(q, c.toLowerCase()) - (c.toLowerCase().includes(q) ? 3 : 0) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, max)
      .map((x) => x.c);
  }
}

function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

let cached: GodotDocsIndex | null = null;
/** Loads the bundled index once (≈25k entries, well under a second). */
export function getGodotDocs(): GodotDocsIndex {
  return (cached ??= GodotDocsIndex.load());
}

const firstParagraph = (d: string, max: number) => {
  const p = d.split(/\n\s*\n|```/)[0].replace(/\s+/g, ' ').trim();
  return p.length > max ? p.slice(0, max - 1).trimEnd() + '…' : p;
};

export function formatSearch(index: GodotDocsIndex, query: string, hits: SearchHit[]): string {
  const lines: string[] = [];
  for (const n of index.notesFor(query)) lines.push(`Note: "${n.from}" is Godot 3. In Godot 4 use ${n.to}.`);
  if (lines.length) lines.push('');
  if (!hits.length) {
    lines.push(`No results for "${query}" in the Godot ${index.version} class reference.`);
    return lines.join('\n');
  }
  hits.forEach((h, i) => {
    const dep = h.entry.x ? ' [deprecated]' : '';
    lines.push(`${i + 1}. ${h.id}  (${h.entry.k})${dep}`);
    lines.push(`   ${h.entry.s}`);
    const desc = firstParagraph(h.entry.d, 280);
    if (desc) lines.push(`   ${desc}`);
  });
  lines.push('', `Source: Godot ${index.version} class reference. Use godot_class_ref for the full text and code samples.`);
  return lines.join('\n');
}

export function formatClassRef(index: GodotDocsIndex, className: string, member?: string): { ok: boolean; text: string } {
  const cls = index.getClass(className);
  if (!cls) {
    const sugg = index.suggestClasses(className);
    return { ok: false, text: `Class "${className}" not found in Godot ${index.version}. Did you mean: ${sugg.join(', ')}?` };
  }
  const chain = index.ancestry(cls.name);

  if (member) {
    const m = member.replace(/\(\)$/, '').toLowerCase();
    const found = index.members(cls.name, true).filter((e) => e.n.toLowerCase() === m);
    if (!found.length) {
      const near = index
        .members(cls.name, true)
        .filter((e) => e.n.toLowerCase().includes(m) || m.includes(e.n.toLowerCase()))
        .slice(0, 8)
        .map((e) => `${e.c}.${e.n}`);
      const alias = GODOT3_ALIASES[m];
      const hint = alias ? ` "${member}" is Godot 3; try ${alias}.` : '';
      return { ok: false, text: `${cls.name} has no member "${member}" (searched ${chain.join(' → ')}).${hint}${near.length ? ` Similar: ${near.join(', ')}` : ''}` };
    }
    const text = found
      .map((e) => [`## ${e.c}.${e.n}  (${e.k})${e.x ? ' [deprecated]' : ''}`, '```gdscript', e.s, '```', e.d || '(no description)'].join('\n'))
      .join('\n\n');
    const inheritedNote = found[0].c !== cls.name ? `\n\n(Inherited by ${cls.name} from ${found[0].c}.)` : '';
    return { ok: true, text: text + inheritedNote };
  }

  const own = index.members(cls.name);
  const group = (k: EntryKind, title: string, fmt: (e: DocEntry) => string) => {
    const list = own.filter((e) => e.k === k);
    return list.length ? [`### ${title} (${list.length})`, ...list.map((e) => `- ${fmt(e)}${e.x ? ' [deprecated]' : ''}`), ''] : [];
  };
  const out = [
    `# ${cls.name}`,
    `Inherits: ${chain.slice(1).join(' → ') || '(none)'}`,
    cls.deprecated ? `**Deprecated:** ${cls.deprecated}` : '',
    '',
    cls.brief,
    '',
    cls.description.length > 2500 ? cls.description.slice(0, 2500) + '…' : cls.description,
    '',
    ...group('property', 'Properties', (e) => e.s),
    ...group('method', 'Methods', (e) => e.s),
    ...group('signal', 'Signals', (e) => e.s),
    ...group('annotation', 'Annotations', (e) => e.s),
    ...group('constant', 'Constants', (e) => e.s),
    `Inherited members: call godot_class_ref with member set to a name from ${chain.slice(1, 3).join(', ') || 'a parent class'}. Source: Godot ${index.version} class reference.`
  ];
  return { ok: true, text: out.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n') };
}
