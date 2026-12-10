import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

/** Walks up from `start` to the nearest folder containing project.godot. */
export function findProjectRoot(start: string): string | null {
  let dir = path.resolve(start);
  for (;;) {
    if (existsSync(path.join(dir, 'project.godot'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** Resolves a `res://` or project-relative path and refuses anything outside the project. */
export function resolveInProject(root: string, p: string): string {
  const rel = p.replace(/^res:\/\//, '');
  const abs = path.resolve(root, rel);
  const inside = path.relative(root, abs);
  if (inside.startsWith('..') || path.isAbsolute(inside)) {
    throw new Error(`Path "${p}" is outside the Godot project.`);
  }
  return abs;
}

export const toResPath = (root: string, abs: string) => 'res://' + path.relative(root, abs).split(path.sep).join('/');

export interface ProjectInfo {
  name: string;
  mainScene: string | null;
  features: string[];
  autoloads: Record<string, string>;
  enabledPlugins: string[];
  inputActions: string[];
}

const unquote = (v: string) => v.trim().replace(/^"(.*)"$/, '$1');
const packedStrings = (v: string) => [...v.matchAll(/"([^"]*)"/g)].map((m) => m[1]);

/** Reads the handful of project.godot settings an agent needs. Multi-line values are skipped safely. */
export function parseProjectGodot(text: string): ProjectInfo {
  const info: ProjectInfo = { name: '', mainScene: null, features: [], autoloads: {}, enabledPlugins: [], inputActions: [] };
  let section = '';
  for (const line of text.split(/\r?\n/)) {
    const sec = line.match(/^\[([^\]]+)\]\s*$/);
    if (sec) {
      section = sec[1];
      continue;
    }
    const kv = line.match(/^([A-Za-z_][\w/.-]*)=(.*)$/);
    if (!kv) continue;
    const [, key, value] = kv;
    if (section === 'application' && key === 'config/name') info.name = unquote(value);
    else if (section === 'application' && key === 'run/main_scene') info.mainScene = unquote(value);
    else if (section === 'application' && key === 'config/features') info.features = packedStrings(value);
    else if (section === 'autoload') info.autoloads[key] = unquote(value).replace(/^\*/, '');
    else if (section === 'editor_plugins' && key === 'enabled') info.enabledPlugins = packedStrings(value);
    else if (section === 'input') info.inputActions.push(key);
  }
  return info;
}

export interface SceneNode {
  name: string;
  type: string | null;
  parent: string | null;
  instance: string | null;
  script: string | null;
  groups: string[];
}

export interface ParsedScene {
  nodes: SceneNode[];
  externalResources: Record<string, { type: string; path: string }>;
}

const attr = (header: string, name: string) => header.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? null;

/** Parses the text .tscn format: [ext_resource] table, [node] headers and each node's script. */
export function parseTscn(text: string): ParsedScene {
  const ext: ParsedScene['externalResources'] = {};
  const nodes: SceneNode[] = [];
  let current: SceneNode | null = null;
  for (const line of text.split(/\r?\n/)) {
    const header = line.match(/^\[(\w+)\s*(.*)\]\s*$/);
    if (header) {
      const [, kind, rest] = header;
      current = null;
      if (kind === 'ext_resource') {
        const id = attr(rest, 'id');
        if (id) ext[id] = { type: attr(rest, 'type') ?? '', path: attr(rest, 'path') ?? '' };
      } else if (kind === 'node') {
        const instanceId = rest.match(/instance=ExtResource\(\s*"?([^")\s]+)"?\s*\)/)?.[1];
        current = {
          name: attr(rest, 'name') ?? '?',
          type: attr(rest, 'type'),
          parent: attr(rest, 'parent'),
          instance: instanceId ? (ext[instanceId]?.path ?? instanceId) : null,
          script: null,
          groups: packedStrings(rest.match(/groups=\[([^\]]*)\]/)?.[1] ?? '')
        };
        nodes.push(current);
      }
      continue;
    }
    const script = current && line.match(/^script\s*=\s*ExtResource\(\s*"?([^")\s]+)"?\s*\)/);
    if (current && script) current.script = ext[script[1]]?.path ?? script[1];
  }
  return { nodes, externalResources: ext };
}

/** Renders the node hierarchy as an indented tree, which is what an agent actually wants to read. */
export function renderSceneTree(scene: ParsedScene): string {
  const lines: string[] = [];
  const pathOf = new Map<SceneNode, string>();
  const children = new Map<string, SceneNode[]>();
  const root = scene.nodes.find((n) => n.parent === null);
  for (const n of scene.nodes) {
    if (n.parent === null) {
      pathOf.set(n, '.');
      continue;
    }
    const p = n.parent === '.' ? n.name : `${n.parent}/${n.name}`;
    pathOf.set(n, p);
    if (!children.has(n.parent)) children.set(n.parent, []);
    children.get(n.parent)!.push(n);
  }
  const describe = (n: SceneNode) =>
    [
      n.name,
      n.type ? `(${n.type})` : n.instance ? `(instance of ${n.instance})` : '',
      n.script ? `script=${n.script}` : '',
      n.groups.length ? `groups=[${n.groups.join(', ')}]` : ''
    ].filter(Boolean).join(' ');
  const walk = (n: SceneNode, prefix: string, isLast: boolean, depth: number) => {
    lines.push(depth === 0 ? describe(n) : `${prefix}${isLast ? '└─ ' : '├─ '}${describe(n)}`);
    const kids = children.get(pathOf.get(n)!) ?? [];
    kids.forEach((k, i) => walk(k, depth === 0 ? '' : prefix + (isLast ? '   ' : '│  '), i === kids.length - 1, depth + 1));
  };
  if (root) walk(root, '', true, 0);
  return lines.join('\n');
}

export async function readText(file: string): Promise<string> {
  return fs.readFile(file, 'utf8');
}
