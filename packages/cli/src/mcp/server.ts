import fs from 'node:fs/promises';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { findProjectRoot, parseProjectGodot, parseTscn, renderSceneTree, resolveInProject, toResPath } from './godotProject.js';
import { formatDiagnostics, godotParserCheck, lintGodot3Patterns } from './gdscriptCheck.js';
import { formatClassRef, formatSearch, getGodotDocs, type EntryKind, type SearchHit } from './godotDocs.js';
import { DocsVectorStore, embedderFromEnv, hybridSearch, type Embedder } from './embeddings.js';
import { appendUsage, summarizeArgs, usageEnabled } from './usage.js';

export interface VgsfMcpOptions {
  /** Directory the client launched us in; the Godot project is searched upwards from here. */
  cwd: string;
  version: string;
  godotBin?: string;
  /** Semantic reranking for godot_docs_search. Defaults to VGSF_EMBEDDINGS; null disables it. */
  embedder?: Embedder | null;
  /** Append each tool call to <project>/.devdock/mcp-usage.jsonl (default: on unless VGSF_MCP_LOG=0). */
  usageLog?: boolean;
}

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };
const text = (t: string): ToolResult => ({ content: [{ type: 'text', text: t }] });
const fail = (t: string): ToolResult => ({ content: [{ type: 'text', text: t }], isError: true });

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

async function readJson(file: string): Promise<Record<string, any> | null> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

function ago(iso: string | undefined): string {
  if (!iso) return 'unknown time';
  const ms = Date.now() - new Date(iso.endsWith('Z') ? iso : iso + 'Z').getTime();
  if (!Number.isFinite(ms)) return iso;
  const min = Math.round(ms / 60000);
  return min < 1 ? 'just now' : min < 60 ? `${min} min ago` : `${Math.round(min / 60)} h ago`;
}

export function createVgsfMcpServer(opts: VgsfMcpOptions): McpServer {
  const server = new McpServer(
    { name: 'vgskillframe', version: opts.version },
    {
      instructions:
        'Godot 4 project tools. Use godot_docs_search / godot_class_ref to confirm Godot 4 APIs instead of relying on memory ' +
        '(many Godot 3 names changed), gdscript_check before finishing any GDScript change, godot_scene_tree to understand a .tscn ' +
        'without reading raw text, and godot_last_crash when the user reports the game crashed.'
    }
  );

  // Every tool goes through this wrapper so calls are timed and logged locally (see usage.ts).
  const logCalls = opts.usageLog ?? usageEnabled();
  let lastHits: number | undefined;
  const registerTool = ((name: string, config: { inputSchema?: unknown }, cb: (...a: unknown[]) => Promise<ToolResult>) =>
    server.registerTool(name, config as never, (async (...a: unknown[]) => {
      const t0 = performance.now();
      lastHits = undefined;
      let res: ToolResult | undefined;
      let err: unknown;
      try {
        res = await cb(...a);
      } catch (e) {
        err = e;
      }
      if (logCalls) {
        const root = findProjectRoot(opts.cwd);
        if (root) {
          const client = server.server.getClientVersion();
          const args = (config.inputSchema ? a[0] : {}) as Record<string, unknown>;
          appendUsage(root, {
            t: new Date().toISOString(),
            tool: name,
            ms: Math.round(performance.now() - t0),
            ok: !err && !res?.isError,
            chars: res?.content.reduce((n, c) => n + c.text.length, 0) ?? 0,
            client: client ? `${client.name} ${client.version}` : undefined,
            arg: summarizeArgs(name, args),
            hits: lastHits,
            error: err ? String((err as Error).message ?? err).slice(0, 200) : res?.isError ? res.content[0]?.text.slice(0, 200) : undefined
          });
        }
      }
      if (err) throw err;
      return res!;
    }) as never)) as unknown as McpServer['registerTool'];

  let embedder: Embedder | null = null;
  let embedderError: string | null = null;
  try {
    embedder = opts.embedder !== undefined ? opts.embedder : embedderFromEnv();
  } catch (e) {
    embedderError = (e as Error).message;
  }
  let store: DocsVectorStore | null = null;

  /** Resolved lazily on each call so the server still starts (and explains itself) outside a project. */
  const project = (): { root: string } | { error: ToolResult } => {
    const root = findProjectRoot(opts.cwd);
    return root
      ? { root }
      : { error: fail(`No project.godot found in ${opts.cwd} or any parent folder. Start the MCP client inside a Godot project.`) };
  };

  registerTool(
    'godot_project_info',
    {
      title: 'Godot project info',
      description: 'Name, main scene, Godot feature version, autoloads (singletons), enabled editor plugins and input actions of the current Godot project.',
      annotations: READ_ONLY
    },
    async () => {
      const p = project();
      if ('error' in p) return p.error;
      const info = parseProjectGodot(await fs.readFile(path.join(p.root, 'project.godot'), 'utf8'));
      const autoloads = Object.entries(info.autoloads);
      return text(
        [
          `Project: ${info.name || '(unnamed)'}  (${p.root})`,
          `Godot features: ${info.features.join(', ') || 'unknown'}`,
          `Main scene: ${info.mainScene ?? 'NOT SET — the game cannot be run with F5 until one is chosen'}`,
          `Autoloads: ${autoloads.length ? autoloads.map(([k, v]) => `${k} → ${v}`).join(', ') : 'none'}`,
          `Enabled plugins: ${info.enabledPlugins.join(', ') || 'none'}`,
          `Input actions: ${info.inputActions.join(', ') || 'none (only built-in ui_* actions)'}`
        ].join('\n')
      );
    }
  );

  const KINDS = ['class', 'method', 'property', 'signal', 'constant', 'annotation', 'theme_item', 'constructor', 'operator'] as const;

  registerTool(
    'godot_docs_search',
    {
      title: 'Search Godot 4 docs',
      description:
        'Searches the official Godot 4 class reference (bundled, works offline) for classes, methods, properties, signals and ' +
        'annotations. Accepts natural language ("check if the player is on the floor") or API names, and flags Godot 3 names.',
      inputSchema: {
        query: z.string().min(1).describe('What you are looking for, in words or API names'),
        class: z.string().optional().describe('Only this class and the classes it inherits from, e.g. "CharacterBody2D"'),
        kind: z.enum(KINDS).optional().describe('Only this kind of entry'),
        limit: z.number().int().min(1).max(25).optional().describe('Number of results (default 8)')
      },
      annotations: READ_ONLY
    },
    async ({ query, class: className, kind, limit }) => {
      const docs = getGodotDocs();
      if (className && !docs.getClass(className)) {
        return fail(`Class "${className}" not found in Godot ${docs.version}. Did you mean: ${docs.suggestClasses(className).join(', ')}?`);
      }
      const searchOpts = { limit, className, kinds: kind ? [kind as EntryKind] : undefined };
      let hits: SearchHit[] | null = null;
      let mode = 'lexical (BM25)';
      if (embedder) {
        try {
          store ??= new DocsVectorStore(docs, embedder);
          hits = await hybridSearch(docs, store, query, searchOpts);
          mode = `hybrid BM25 + ${embedder.id}${store.complete ? '' : ' (rerank; run `vgskillframe docs index` for full vector recall)'}`;
        } catch (e) {
          mode = `lexical (BM25); embeddings failed: ${(e as Error).message.slice(0, 160)}`;
        }
      } else if (embedderError) {
        mode = `lexical (BM25); VGSF_EMBEDDINGS ignored: ${embedderError}`;
      }
      hits ??= docs.search(query, searchOpts);
      lastHits = hits.length;
      return text(`${formatSearch(docs, query, hits)}\nRanking: ${mode}.`);
    }
  );

  registerTool(
    'godot_class_ref',
    {
      title: 'Godot 4 class reference',
      description:
        'Full reference for a Godot 4 class (inheritance, description, properties, methods, signals, constants) or, with `member`, ' +
        'the exact signature and description of one method/property/signal, including inherited ones.',
      inputSchema: {
        class: z.string().min(1).describe('Class name, e.g. "CharacterBody2D", "@GDScript", "@GlobalScope"'),
        member: z.string().optional().describe('Method, property, signal or constant name, e.g. "move_and_slide"')
      },
      annotations: READ_ONLY
    },
    async ({ class: className, member }) => {
      const r = formatClassRef(getGodotDocs(), className, member);
      return r.ok ? text(r.text) : fail(r.text);
    }
  );

  registerTool(
    'godot_scene_tree',
    {
      title: 'Scene node tree',
      description: 'Parses a .tscn file and returns its node hierarchy with types, attached scripts, instanced sub-scenes and groups.',
      inputSchema: { scene: z.string().describe('Scene path, e.g. "res://main.tscn" or "levels/level1.tscn"') },
      annotations: READ_ONLY
    },
    async ({ scene }) => {
      const p = project();
      if ('error' in p) return p.error;
      let abs: string;
      try {
        abs = resolveInProject(p.root, scene);
      } catch (e) {
        return fail((e as Error).message);
      }
      if (!abs.endsWith('.tscn')) return fail('Only text scenes (.tscn) can be parsed.');
      let raw: string;
      try {
        raw = await fs.readFile(abs, 'utf8');
      } catch {
        return fail(`Scene not found: ${toResPath(p.root, abs)}`);
      }
      const parsed = parseTscn(raw);
      if (parsed.nodes.length === 0) return fail(`${toResPath(p.root, abs)} has no [node] entries.`);
      return text(`${toResPath(p.root, abs)} — ${parsed.nodes.length} node(s)\n\n${renderSceneTree(parsed)}`);
    }
  );

  registerTool(
    'gdscript_check',
    {
      title: 'Check GDScript',
      description:
        'Checks GDScript for Godot 3 syntax that breaks in Godot 4 (yield, export, KinematicBody, string connect, ...) and, ' +
        'when Godot is installed, runs the real Godot parser. Pass `path` for a project file or `code` for a snippet.',
      inputSchema: {
        path: z.string().optional().describe('Project script, e.g. "res://player.gd"'),
        code: z.string().optional().describe('GDScript source to check instead of a file')
      },
      annotations: READ_ONLY
    },
    async ({ path: scriptPath, code }) => {
      if (!scriptPath === !code) return fail('Pass exactly one of `path` or `code`.');
      let source = code ?? '';
      let root: string | undefined;
      let res: string | undefined;
      if (scriptPath) {
        const p = project();
        if ('error' in p) return p.error;
        let abs: string;
        try {
          abs = resolveInProject(p.root, scriptPath);
        } catch (e) {
          return fail((e as Error).message);
        }
        try {
          source = await fs.readFile(abs, 'utf8');
        } catch {
          return fail(`Script not found: ${toResPath(p.root, abs)}`);
        }
        root = p.root;
        res = toResPath(p.root, abs);
      }
      const rules = lintGodot3Patterns(source);
      const parser = await godotParserCheck(source, { godotBin: opts.godotBin, projectRoot: root, resPath: res });
      const diags = [...rules, ...parser.diagnostics];
      const errors = diags.filter((d) => d.severity === 'error').length;
      const header = `${res ?? 'snippet'}: ${errors} error(s), ${diags.length - errors} warning(s). Godot parser: ${
        parser.ran ? 'ran' : `skipped (${parser.reason})`
      }`;
      return text(`${header}\n\n${formatDiagnostics(diags)}`);
    }
  );

  registerTool(
    'godot_editor_state',
    {
      title: 'Live editor state',
      description: 'The scene currently open in the Godot editor and its node list, as exported by the VGSkillFrame editor plugin.',
      annotations: READ_ONLY
    },
    async () => {
      const p = project();
      if ('error' in p) return p.error;
      const state = await readJson(path.join(p.root, '.devdock/editor_state.json'));
      if (!state) return fail('No editor state yet. Open the project in Godot with the VGSkillFrame plugin enabled (vgskillframe init).');
      const scene = state.active_scene ?? {};
      if (!scene.has_active_scene) return text(`Editor open (Godot ${state.godot_version}), no scene open. Updated ${ago(state.updated_at)}.`);
      const nodes = (scene.nodes ?? []) as { name: string; type: string; depth: number; script?: string }[];
      const tree = nodes.map((n) => `${'  '.repeat(n.depth)}${n.name} (${n.type})${n.script ? ` script=${n.script}` : ''}`).join('\n');
      return text(`Open scene: ${scene.scene_file_path || '(unsaved)'} — ${scene.node_count} node(s), Godot ${state.godot_version}, updated ${ago(state.updated_at)}\n\n${tree}`);
    }
  );

  registerTool(
    'godot_last_crash',
    {
      title: 'Last game run (Blackbox)',
      description: 'Result of the last recorded game run: crash errors with file:line, and the input events right before them.',
      annotations: READ_ONLY
    },
    async () => {
      const p = project();
      if ('error' in p) return p.error;
      const flight = await readJson(path.join(p.root, '.devdock/telemetry/last_flight.json'));
      if (!flight) return text('No run recorded. Record one with `vgskillframe record`.');
      const incidents = (flight.incidents ?? []) as Record<string, any>[];
      const events = ((flight.recentEvents ?? []) as Record<string, any>[]).slice(-15);
      return text(
        [
          `Last run: ${String(flight.status ?? 'unknown').toUpperCase()} (${flight.startedAt ?? '?'} → ${flight.endedAt ?? '?'}, Godot ${flight.godotVersion ?? '?'})`,
          ...incidents.map(
            (i) => `- ${i.errorType ?? 'Error'}: ${i.errorMessage ?? ''}${i.sourceFile ? ` at ${i.sourceFile}:${i.sourceLine ?? '?'}` : ''}`
          ),
          events.length ? `\nLast ${events.length} events:\n${events.map((e) => `  ${e.timestamp ?? ''} ${e.type}: ${e.action ?? ''}`).join('\n')}` : ''
        ].join('\n')
      );
    }
  );

  return server;
}

export async function serveStdio(opts: VgsfMcpOptions): Promise<void> {
  const server = createVgsfMcpServer(opts);
  await server.connect(new StdioServerTransport());
  // stdout belongs to the protocol: diagnostics go to stderr only.
  process.stderr.write(`vgskillframe MCP server v${opts.version} ready (cwd: ${opts.cwd})\n`);
}
