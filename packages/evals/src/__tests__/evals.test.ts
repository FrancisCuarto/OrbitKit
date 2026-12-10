import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractGdscript } from '../code.js';
import { gradeAnswer, isPassing } from '../graders.js';
import { loadTasks, runEvals } from '../runner.js';
import { MockProvider } from '../providers.js';
import { renderMarkdown, summarize } from '../report.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const tasksDir = path.resolve(here, '../../tasks');
const skillsDir = path.resolve(here, '../../../../skills');

describe('extractGdscript', () => {
  it('joins fenced blocks and ignores the prose around them', () => {
    expect(extractGdscript('Sure!\n```gdscript\nvar a = 1\n```\nand\n```\nvar b = 2\n```')).toBe('var a = 1\n\n\nvar b = 2');
  });
  it('falls back to raw text', () => expect(extractGdscript('var a = 1')).toBe('var a = 1'));
});

describe('gradeAnswer', () => {
  const checks = [
    { type: 'forbidden', pattern: '\\bTileMap\\b', why: 'old' },
    { type: 'required', pattern: '\\bTileMapLayer\\b', why: 'new' }
  ] as const;
  it('passes Godot 4 code', async () => {
    const r = await gradeAnswer('```gdscript\n@onready var l: TileMapLayer = $L\n```', [...checks]);
    expect(isPassing(r)).toBe(true);
  });
  it('fails Godot 3 code', async () => {
    const r = await gradeAnswer('```gdscript\nonready var m = $TileMap\n```', [...checks]);
    expect(isPassing(r)).toBe(false);
  });
  it('does not penalise a forbidden word that only appears in a comment', async () => {
    const r = await gradeAnswer('# do not use TileMap\nvar l: TileMapLayer', [...checks]);
    expect(isPassing(r)).toBe(true);
  });
  it('never passes when nothing could be evaluated', async () => {
    const r = await gradeAnswer('var a = 1', [{ type: 'godot-parse' }]);
    expect(r[0].status).toBe('skipped');
    expect(isPassing(r)).toBe(false);
  });
});

describe('task definitions', () => {
  it('are well formed and point at real skills', async () => {
    const tasks = await loadTasks(tasksDir);
    expect(tasks.length).toBeGreaterThanOrEqual(10);
    expect(new Set(tasks.map((t) => t.id)).size).toBe(tasks.length);
    for (const t of tasks) {
      expect(t.checks.length, t.id).toBeGreaterThan(0);
      for (const c of t.checks) if (c.type !== 'godot-parse') expect(() => new RegExp(c.pattern, c.flags ?? 'm'), t.id).not.toThrow();
    }
    const { access } = await import('node:fs/promises');
    for (const id of new Set(tasks.map((t) => t.skill))) await access(path.join(skillsDir, id, 'SKILL.md'));
  });
});

describe('runner + report (offline)', () => {
  // Mock "model" that only writes Godot 4 code when the skill is in the system prompt.
  const provider = new MockProvider(({ system }) =>
    system ? 'class_name State\nsignal transitioned\nfunc physics_update():\n\tawait get_tree().process_frame\n@export var s := 1\n@onready var n := $N\nTileMapLayer FileAccess .pressed.connect( .emit( CharacterBody2D move_and_slide() sha256 rename'
           : 'yield()\nonready var n = $TileMap')
  ;
  it('shows a positive delta when the skill helps and records tokens', async () => {
    const tasks = (await loadTasks(tasksDir)).filter((t) => t.id === 'syntax-annotations' || t.id === 'fsm-enemy');
    const results = await runEvals({ provider, tasks, skillsDir, runs: 2, concurrency: 3, grade: {} });
    expect(results).toHaveLength(2 * 2 * 2);
    const { byTask } = summarize(results);
    const a = byTask.get('syntax-annotations')!;
    expect(a.baseline.passed).toBe(0);
    expect(a['with-skill'].total).toBe(2);
    const md = renderMarkdown(results, { provider: 'mock', runs: 2, date: '2026-01-01', dryRun: true });
    expect(md).toContain('DRY RUN');
    expect(md).toContain('| `syntax-annotations` |');
  });
  it('excludes API errors from rates instead of counting them as failures', async () => {
    const boom = { name: 'boom', complete: async () => { throw new Error('503'); } };
    const tasks = (await loadTasks(tasksDir)).slice(0, 1);
    const results = await runEvals({ provider: boom, tasks, skillsDir, runs: 1, concurrency: 1, grade: {} });
    expect(results.every((r) => r.error === '503')).toBe(true);
    const { byTask } = summarize(results);
    expect([...byTask.values()][0].baseline.total).toBe(0);
  });
});
