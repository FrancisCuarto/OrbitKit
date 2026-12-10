import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export interface Diagnostic {
  line: number;
  severity: 'error' | 'warning';
  message: string;
  source: 'godot3-rule' | 'godot-parser';
}

/** Godot 3 habits that LLMs keep producing in Godot 4 code, with the Godot 4 replacement. */
const RULES: { re: RegExp; severity: Diagnostic['severity']; message: string }[] = [
  { re: /^\s*tool\s*$/, severity: 'error', message: '`tool` keyword was removed: use the `@tool` annotation.' },
  { re: /^\s*export\b/, severity: 'error', message: '`export` keyword was removed: use `@export`.' },
  { re: /^\s*onready\b/, severity: 'error', message: '`onready` keyword was removed: use `@onready`.' },
  { re: /\byield\s*\(/, severity: 'error', message: '`yield()` was removed: use `await signal`.' },
  { re: /\bsetget\b/, severity: 'error', message: '`setget` was removed: use property `get:`/`set(value):` blocks.' },
  { re: /\b(File|Directory)\.new\(/, severity: 'error', message: '`File`/`Directory` were removed: use `FileAccess.open()` / `DirAccess.open()`.' },
  { re: /\bKinematicBody(2D|3D)?\b/, severity: 'error', message: '`KinematicBody` was renamed: use `CharacterBody2D`/`CharacterBody3D`.' },
  { re: /\bSpatial\b/, severity: 'error', message: '`Spatial` was renamed: use `Node3D`.' },
  { re: /\bPool(Byte|Int|Real|String|Vector2|Vector3|Color)Array\b/, severity: 'error', message: '`Pool*Array` types were renamed: use `Packed*Array`.' },
  { re: /\.instance\(\s*\)/, severity: 'error', message: '`PackedScene.instance()` was renamed: use `instantiate()`.' },
  { re: /\brand_range\(/, severity: 'error', message: '`rand_range()` was removed: use `randf_range()` or `randi_range()`.' },
  { re: /\b(deg2rad|rad2deg)\(/, severity: 'error', message: '`deg2rad`/`rad2deg` were renamed: use `deg_to_rad()`/`rad_to_deg()`.' },
  { re: /\bchange_scene\(\s*["']/, severity: 'error', message: '`change_scene(path)` was renamed: use `change_scene_to_file()`.' },
  { re: /\.connect\(\s*["']/, severity: 'error', message: 'String-based `connect("signal", obj, "method")` was removed: use `signal_name.connect(callable)`.' },
  { re: /move_and_slide\(\s*[^)\s]/, severity: 'error', message: '`move_and_slide()` takes no arguments in Godot 4: assign `velocity` first.' },
  { re: /\bTileMap\b/, severity: 'warning', message: '`TileMap` is deprecated since Godot 4.3: prefer `TileMapLayer`.' },
  { re: /\bemit_signal\(\s*["']/, severity: 'warning', message: 'Prefer `signal_name.emit(args)` over `emit_signal("name")`.' }
];

/**
 * Keeps only code: drops a trailing `# comment` and empties string literals (keeping the quotes, which
 * rules like string-based connect() need), so text inside strings or comments never triggers a rule.
 */
export function codeOnly(line: string): string {
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) {
        quote = null;
        out += c;
      }
    } else if (c === '"' || c === "'") {
      quote = c;
      out += c;
    } else if (c === '#') break;
    else out += c;
  }
  return out;
}

export function lintGodot3Patterns(code: string): Diagnostic[] {
  const out: Diagnostic[] = [];
  code.split(/\r?\n/).forEach((raw, i) => {
    const line = codeOnly(raw);
    for (const r of RULES) if (r.re.test(line)) out.push({ line: i + 1, severity: r.severity, message: r.message, source: 'godot3-rule' });
  });
  return out;
}

function run(bin: string, args: string[], timeoutMs: number): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`godot did not finish within ${timeoutMs / 1000}s`));
    }, timeoutMs);
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, out });
    });
  });
}

/** Extracts "Parse Error: msg ... (res://file.gd:LINE)" pairs from Godot's output. */
export function parseGodotErrors(output: string, resPath: string): Diagnostic[] {
  const out: Diagnostic[] = [];
  const lines = output.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/SCRIPT ERROR:\s*(?:Parse Error:\s*)?(.*)$/);
    if (!m) continue;
    const loc = (lines[i + 1] ?? '').match(new RegExp(`${resPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:(\\d+)`));
    out.push({ line: loc ? Number(loc[1]) : 0, severity: 'error', message: m[1].trim(), source: 'godot-parser' });
  }
  return out;
}

export interface ParserResult {
  ran: boolean;
  reason?: string;
  diagnostics: Diagnostic[];
}

/**
 * Runs Godot's real GDScript parser. With `projectRoot` + `resPath` the check runs inside the user's
 * project so class_name/autoload references resolve; otherwise in a throwaway project.
 */
export async function godotParserCheck(
  code: string,
  opts: { godotBin?: string; projectRoot?: string; resPath?: string; timeoutMs?: number }
): Promise<ParserResult> {
  const bin = opts.godotBin ?? process.env.GODOT_BIN ?? 'godot';
  const timeoutMs = opts.timeoutMs ?? 60_000;
  let tmp: string | null = null;
  try {
    let root = opts.projectRoot;
    let res = opts.resPath;
    if (!root || !res) {
      tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'vgsf-mcp-'));
      await fs.writeFile(path.join(tmp, 'project.godot'), 'config_version=5\n[application]\nconfig/name="check"\n');
      await fs.writeFile(path.join(tmp, 'snippet.gd'), code);
      root = tmp;
      res = 'res://snippet.gd';
    }
    const { code: exit, out } = await run(bin, ['--headless', '--path', root, '--check-only', '--script', res], timeoutMs);
    const diagnostics = parseGodotErrors(out, res);
    if (diagnostics.length === 0 && exit !== 0) {
      diagnostics.push({ line: 0, severity: 'error', message: `godot exited with code ${exit}`, source: 'godot-parser' });
    }
    return { ran: true, diagnostics };
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    return {
      ran: false,
      reason: err.code === 'ENOENT' ? `Godot binary "${bin}" not found (set GODOT_BIN).` : err.message,
      diagnostics: []
    };
  } finally {
    if (tmp) await fs.rm(tmp, { recursive: true, force: true });
  }
}

export function formatDiagnostics(diags: Diagnostic[]): string {
  if (diags.length === 0) return 'No problems found.';
  return diags
    .sort((a, b) => a.line - b.line)
    .map((d) => `${d.line ? `line ${d.line}` : 'file'}: ${d.severity.toUpperCase()} [${d.source}] ${d.message}`)
    .join('\n');
}
