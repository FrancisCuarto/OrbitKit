import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createVgsfMcpServer } from '../mcp/server.js';
import { parseProjectGodot, parseTscn, renderSceneTree, resolveInProject, findProjectRoot } from '../mcp/godotProject.js';
import { lintGodot3Patterns, parseGodotErrors } from '../mcp/gdscriptCheck.js';
import { installMcpServer, pruneDeadMcpServers } from '../core/mcpManager.js';
import { getGodotDocs, tokenize, stem, formatClassRef } from '../mcp/godotDocs.js';
import { evaluateRetrieval, loadRetrievalQueries } from '../mcp/docsEval.js';

const PROJECT = `config_version=5

[application]

config/name="Demo"
run/main_scene="res://main.tscn"
config/features=PackedStringArray("4.3", "Forward Plus")

[autoload]

Game="*res://game.gd"

[editor_plugins]

enabled=PackedStringArray("res://addons/vgskillframe/plugin.cfg")

[input]

jump={
"deadzone": 0.5,
"events": []
}
`;

const SCENE = `[gd_scene load_steps=3 format=3]

[ext_resource type="Script" path="res://player.gd" id="1_p"]
[ext_resource type="PackedScene" path="res://enemy.tscn" id="2_e"]

[node name="Main" type="Node2D"]

[node name="Player" type="CharacterBody2D" parent="." groups=["players"]]
script = ExtResource("1_p")

[node name="Sprite2D" type="Sprite2D" parent="Player"]

[node name="Enemy" parent="." instance=ExtResource("2_e")]
`;

const GODOT3 = `extends KinematicBody2D
export var speed = 100
onready var sprite = $Sprite
func _ready():
\tbutton.connect("pressed", self, "_on_pressed")  # old style
\tyield(get_tree().create_timer(1.0), "timeout")
\tvar s = "# not a comment yield("
\tmove_and_slide(velocity)
`;

const hasGodot = spawnSync(process.env.GODOT_BIN ?? 'godot', ['--version']).status === 0;

describe('Godot project parsing', () => {
  it('reads project.godot settings and skips multi-line values', () => {
    const info = parseProjectGodot(PROJECT);
    expect(info).toMatchObject({ name: 'Demo', mainScene: 'res://main.tscn', features: ['4.3', 'Forward Plus'] });
    expect(info.autoloads).toEqual({ Game: 'res://game.gd' });
    expect(info.enabledPlugins).toEqual(['res://addons/vgskillframe/plugin.cfg']);
    expect(info.inputActions).toEqual(['jump']);
  });

  it('parses .tscn nodes, scripts, instances and groups into a tree', () => {
    const scene = parseTscn(SCENE);
    expect(scene.nodes.map((n) => n.name)).toEqual(['Main', 'Player', 'Sprite2D', 'Enemy']);
    expect(scene.nodes[1]).toMatchObject({ script: 'res://player.gd', groups: ['players'] });
    expect(scene.nodes[3].instance).toBe('res://enemy.tscn');
    expect(renderSceneTree(scene)).toBe(
      [
        'Main (Node2D)',
        '├─ Player (CharacterBody2D) script=res://player.gd groups=[players]',
        '│  └─ Sprite2D (Sprite2D)',
        '└─ Enemy (instance of res://enemy.tscn)'
      ].join('\n')
    );
  });

  it('refuses paths that escape the project', () => {
    expect(() => resolveInProject('/p', 'res://../etc/passwd')).toThrow(/outside/);
    expect(() => resolveInProject('/p', '/etc/passwd')).toThrow(/outside/);
    expect(resolveInProject('/p', 'res://a/b.gd')).toBe(path.resolve('/p/a/b.gd'));
  });
});

describe('GDScript Godot 3 rules', () => {
  it('flags Godot 3 habits with line numbers, ignoring comments and strings', () => {
    const d = lintGodot3Patterns(GODOT3);
    const byLine = (n: number) => d.filter((x) => x.line === n).map((x) => x.message);
    expect(byLine(1).join()).toMatch(/CharacterBody2D/);
    expect(byLine(2).join()).toMatch(/@export/);
    expect(byLine(3).join()).toMatch(/@onready/);
    expect(byLine(5).join()).toMatch(/connect/);
    expect(byLine(6).join()).toMatch(/await/);
    expect(byLine(7)).toEqual([]); // "yield(" inside a string, "#" inside a string
    expect(byLine(8).join()).toMatch(/move_and_slide/);
  });

  it('accepts clean Godot 4 code', () => {
    const ok = 'extends CharacterBody2D\n@export var speed := 100.0\nfunc _physics_process(_d: float) -> void:\n\tmove_and_slide()\n\tawait get_tree().process_frame\n';
    expect(lintGodot3Patterns(ok)).toEqual([]);
  });

  it('maps Godot parser output to line numbers', () => {
    const out = 'SCRIPT ERROR: Parse Error: Cannot assign a value of type String to variable "x".\n          at: GDScript::reload (res://snippet.gd:4)\n';
    expect(parseGodotErrors(out, 'res://snippet.gd')).toEqual([
      { line: 4, severity: 'error', message: 'Cannot assign a value of type String to variable "x".', source: 'godot-parser' }
    ]);
  });
});

describe('MCP server (in-memory client)', () => {
  let root: string;
  let client: Client;

  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'vgsf-mcp-'));
    await fs.writeFile(path.join(root, 'project.godot'), PROJECT);
    await fs.writeFile(path.join(root, 'main.tscn'), SCENE);
    await fs.writeFile(path.join(root, 'player.gd'), GODOT3);
    await fs.mkdir(path.join(root, '.devdock/telemetry'), { recursive: true });
    await fs.writeFile(
      path.join(root, '.devdock/telemetry/last_flight.json'),
      JSON.stringify({ status: 'crashed', godotVersion: '4.8.0', incidents: [{ errorType: 'Invalid access', errorMessage: 'null instance', sourceFile: 'res://player.gd', sourceLine: 42 }], recentEvents: [{ type: 'input', action: 'Space' }] })
    );
    await fs.mkdir(path.join(root, 'levels'), { recursive: true });

    // Started from a subfolder: the server must find project.godot upwards.
    const server = createVgsfMcpServer({ cwd: path.join(root, 'levels'), version: 'test', godotBin: hasGodot ? undefined : '/nonexistent/godot', embedder: null, usageLog: true });
    const [a, b] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'test', version: '1' });
    await Promise.all([server.connect(a), client.connect(b)]);
  });
  afterAll(async () => {
    await client.close();
    await fs.rm(root, { recursive: true, force: true });
  });

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
    return { text: r.content[0].text, isError: !!r.isError };
  };

  it('lists the read-only tools', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'gdscript_check',
      'godot_class_ref',
      'godot_docs_search',
      'godot_editor_state',
      'godot_last_crash',
      'godot_project_info',
      'godot_scene_tree'
    ]);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);
  });

  it('godot_project_info', async () => {
    const r = await call('godot_project_info');
    expect(r.text).toContain('Project: Demo');
    expect(r.text).toContain('Game → res://game.gd');
  });

  it('godot_scene_tree, including path traversal refusal', async () => {
    expect((await call('godot_scene_tree', { scene: 'res://main.tscn' })).text).toContain('└─ Enemy (instance of res://enemy.tscn)');
    const bad = await call('godot_scene_tree', { scene: '../../etc/passwd.tscn' });
    expect(bad.isError).toBe(true);
  });

  it('gdscript_check on a project file and on a snippet', async () => {
    const file = await call('gdscript_check', { path: 'res://player.gd' });
    expect(file.text).toMatch(/res:\/\/player\.gd: \d+ error/);
    expect(file.text).toContain('line 6: ERROR [godot3-rule]');
    const both = await call('gdscript_check', { path: 'res://player.gd', code: 'x' });
    expect(both.isError).toBe(true);
  });

  it.runIf(hasGodot)('gdscript_check runs the real Godot parser on snippets', async () => {
    const r = await call('gdscript_check', { code: 'extends Node\nfunc _ready() -> void:\n\tvar x: int = "a"\n' });
    expect(r.text).toContain('Godot parser: ran');
    expect(r.text).toMatch(/line 3: ERROR \[godot-parser\]/);
  }, 90_000);

  it('godot_last_crash and godot_editor_state', async () => {
    const crash = await call('godot_last_crash');
    expect(crash.text).toContain('CRASHED');
    expect(crash.text).toContain('res://player.gd:42');
    const state = await call('godot_editor_state');
    expect(state.isError).toBe(true);
    expect(state.text).toMatch(/No editor state yet/);
  });

  it('finds the project from a subfolder and fails clearly outside one', async () => {
    expect(findProjectRoot(path.join(root, 'levels'))).toBe(root);
    const outside = createVgsfMcpServer({ cwd: os.tmpdir(), version: 'test', embedder: null });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const c = new Client({ name: 't', version: '1' });
    await Promise.all([outside.connect(a), c.connect(b)]);
    const r = (await c.callTool({ name: 'godot_project_info', arguments: {} })) as { content: { text: string }[]; isError?: boolean };
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/No project.godot/);
    await c.close();
  });
  it('logs every tool call locally and summarises usage', async () => {
    await call('godot_docs_search', { query: 'zzqxv qqwvbk' });
    const { readUsage, summarizeUsage, formatUsage } = await import('../mcp/usage.js');
    const recs = readUsage(root);
    expect(recs.length).toBeGreaterThan(3);
    expect(recs.every((r) => r.client === 'test 1')).toBe(true);
    const snippet = recs.find((r) => r.tool === 'gdscript_check' && r.arg?.startsWith('<snippet'));
    expect(snippet).toBeDefined(); // code bodies are never stored
    const s = summarizeUsage(recs);
    expect(s.total).toBe(recs.length);
    expect(s.zeroHitQueries).toContain('zzqxv qqwvbk');
    expect(formatUsage(s)).toMatch(/godot_docs_search/);
  });
});

describe('.mcp.json migration', () => {
  it('removes unpublished @devdock servers but keeps user entries', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vgsf-prune-'));
    await fs.writeFile(
      path.join(dir, '.mcp.json'),
      JSON.stringify({
        mcpServers: {
          'godot-lsp': { command: 'npx', args: ['-y', '@devdock/mcp-godot-lsp'] },
          'godot-docs': { command: 'my-own-godot-docs', args: [] },
          mine: { command: 'node', args: ['x.js'] }
        }
      })
    );
    expect(await pruneDeadMcpServers(dir)).toEqual(['godot-lsp']);
    const cfg = JSON.parse(await fs.readFile(path.join(dir, '.mcp.json'), 'utf8'));
    expect(Object.keys(cfg.mcpServers).sort()).toEqual(['godot-docs', 'mine']);
    const legacy = await installMcpServer(dir, 'godot-lsp');
    expect(legacy.success).toBe(false);
    expect(legacy.message).toMatch(/never published/);
    await fs.rm(dir, { recursive: true, force: true });
  });
});

describe('Godot docs search (bundled class reference)', () => {
  const docs = getGodotDocs();

  it('tokenizes identifiers and prose consistently', () => {
    expect(tokenize('CharacterBody2D')).toEqual(['characterbody2d', 'character', 'body', '2d']);
    expect(tokenize('is_on_floor')).toEqual(['is_on_floor', 'floor']);
    expect(stem('paused')).toBe(stem('pause'));
    expect(stem('entered')).toBe(stem('enters'));
  });

  it('finds the Godot 4 API for natural-language and Godot 3 queries', () => {
    expect(docs.search('instantiate a PackedScene', { limit: 3 }).map((h) => h.id)).toContain('PackedScene.instantiate');
    expect(docs.search('KinematicBody2D velocity', { limit: 3 }).map((h) => h.id)).toContain('CharacterBody2D.velocity');
    expect(docs.notesFor('KinematicBody2D velocity')).toEqual([{ from: 'KinematicBody2D', to: 'CharacterBody2D' }]);
    // A plain English word is not treated as the Godot 3 class "File".
    expect(docs.notesFor('change to another scene file')).toEqual([]);
  });

  it('filters by class including inherited members', () => {
    const hits = docs.search('queue free', { className: 'CharacterBody2D', limit: 5 });
    expect(hits[0].id).toBe('Node.queue_free');
    expect(hits.every((h) => docs.ancestry('CharacterBody2D').includes(h.entry.c))).toBe(true);
  });

  it('returns class and member references, with suggestions on misses', () => {
    const cls = formatClassRef(docs, 'characterbody2d');
    expect(cls.ok).toBe(true);
    expect(cls.text).toMatch(/^# CharacterBody2D\nInherits: PhysicsBody2D → CollisionObject2D → Node2D/);
    const member = formatClassRef(docs, 'CharacterBody2D', 'queue_free()');
    expect(member.text).toMatch(/Inherited by CharacterBody2D from Node/);
    const old = formatClassRef(docs, 'KinematicBody2D');
    expect(old.ok).toBe(false);
    expect(old.text).toMatch(/Did you mean: CharacterBody2D/);
  });

  it('keeps retrieval quality on the held-out eval set', () => {
    const m = evaluateRetrieval(docs, loadRetrievalQueries().filter((q) => q.split === 'test'));
    // Measured 0.96 / 0.70 for 4.7.2-stable; thresholds leave room for index rebuilds.
    expect(m.recallAt5).toBeGreaterThanOrEqual(0.85);
    expect(m.mrr).toBeGreaterThanOrEqual(0.6);
  });

  it('serves docs through MCP', async () => {
    const server = createVgsfMcpServer({ cwd: os.tmpdir(), version: 'test', embedder: null });
    const c = new Client({ name: 't', version: '0' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), c.connect(b)]);
    const r = (await c.callTool({ name: 'godot_docs_search', arguments: { query: 'check if player is on the floor', limit: 5 } })) as {
      content: { text: string }[];
    };
    expect(r.content[0].text).toMatch(/is_on_floor\(\) -> bool/);
    const bad = (await c.callTool({ name: 'godot_class_ref', arguments: { class: 'Spatial' } })) as { isError?: boolean; content: { text: string }[] };
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toMatch(/Node3D/);
    await c.close();
  });
});

describe('Hybrid docs search (embeddings)', () => {
  const docs = getGodotDocs();
  // Deterministic stand-in for a real model: hashed bag of words, so tests need no network or model download.
  const fake = {
    id: 'fake-bow',
    calls: 0,
    async embed(texts: string[]) {
      this.calls += texts.length;
      return texts.map((t) => {
        const v = new Float32Array(64);
        for (const w of tokenize(t)) v[[...w].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 64] += 1;
        const n = Math.hypot(...v) || 1;
        return v.map((x) => x / n);
      });
    }
  };

  it('reads the provider from VGSF_EMBEDDINGS and validates keys', async () => {
    const { embedderFromEnv } = await import('../mcp/embeddings.js');
    expect(embedderFromEnv({})).toBeNull();
    expect(embedderFromEnv({ VGSF_EMBEDDINGS: 'ollama' })?.id).toBe('ollama-nomic-embed-text');
    expect(() => embedderFromEnv({ VGSF_EMBEDDINGS: 'openai' })).toThrow(/OPENAI_API_KEY/);
    expect(embedderFromEnv({ VGSF_EMBEDDINGS: 'gemini', GEMINI_API_KEY: 'x' })?.id).toBe('gemini-gemini-embedding-001');
    expect(() => embedderFromEnv({ VGSF_EMBEDDINGS: 'nope' })).toThrow(/Unknown/);
  });

  it('reranks BM25 candidates, caches vectors on disk and respects filters', async () => {
    const { DocsVectorStore, hybridSearch } = await import('../mcp/embeddings.js');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vgsf-emb-'));
    const store = new DocsVectorStore(docs, fake, dir);
    const hits = await hybridSearch(docs, store, 'instantiate a PackedScene', { limit: 5 });
    expect(hits.map((h) => h.id)).toContain('PackedScene.instantiate');
    expect(store.complete).toBe(false);
    const filtered = await hybridSearch(docs, store, 'queue free', { className: 'CharacterBody2D', limit: 5 });
    expect(filtered.every((h) => docs.ancestry('CharacterBody2D').includes(h.entry.c))).toBe(true);

    const before = fake.calls;
    const reloaded = new DocsVectorStore(docs, fake, dir);
    expect(reloaded.size).toBe(store.size);
    await hybridSearch(docs, reloaded, 'instantiate a PackedScene', { limit: 5 });
    expect(fake.calls - before).toBe(1); // only the query was embedded; candidates came from the cache
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('falls back to BM25 in MCP when embeddings fail', async () => {
    const broken = { id: 'broken', embed: async () => Promise.reject(new Error('connection refused')) };
    const server = createVgsfMcpServer({ cwd: os.tmpdir(), version: 'test', embedder: broken });
    const c = new Client({ name: 't', version: '0' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), c.connect(b)]);
    const r = (await c.callTool({ name: 'godot_docs_search', arguments: { query: 'instantiate a PackedScene' } })) as { content: { text: string }[] };
    expect(r.content[0].text).toMatch(/PackedScene\.instantiate/);
    expect(r.content[0].text).toMatch(/embeddings failed: connection refused/);
    await c.close();
  });
});
