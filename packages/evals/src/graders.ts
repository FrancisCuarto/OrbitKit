import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Check, CheckResult } from './types.js';
import { extractGdscript } from './code.js';

export interface GradeOptions {
  /** Path to the godot binary, or undefined to skip compile checks. */
  godotBin?: string;
  timeoutMs?: number;
}

/** Runs `godot --headless --check-only` on a script. Resolves with the problem text, or null if it parses. */
export async function godotParseError(code: string, opts: GradeOptions): Promise<string | null> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vgsf-eval-'));
  try {
    await fs.writeFile(path.join(dir, 'project.godot'), 'config_version=5\n[application]\nconfig/name="eval"\n');
    await fs.writeFile(path.join(dir, 'answer.gd'), code);
    return await new Promise<string | null>((resolve, reject) => {
      const child = spawn(
        opts.godotBin!,
        ['--headless', '--path', dir, '--check-only', '--script', 'res://answer.gd'],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );
      let out = '';
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (out += d));
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error('godot timed out'));
      }, opts.timeoutMs ?? 30_000);
      child.on('error', (e) => {
        clearTimeout(timer);
        reject(e);
      });
      child.on('close', (codeNum) => {
        clearTimeout(timer);
        const bad = /(Parse Error|SCRIPT ERROR|Failed to load script)/.test(out);
        if (codeNum !== 0 || bad) {
          resolve(out.split('\n').filter((l) => /error/i.test(l)).slice(0, 3).join(' | ') || `exit ${codeNum}`);
        } else resolve(null);
      });
    });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

export async function gradeAnswer(answer: string, checks: Check[], opts: GradeOptions = {}): Promise<CheckResult[]> {
  const code = extractGdscript(answer);
  const results: CheckResult[] = [];
  for (const check of checks) {
    if (check.type === 'godot-parse') {
      if (!opts.godotBin) {
        results.push({ check, status: 'skipped', detail: 'godot binary not available' });
        continue;
      }
      try {
        const problem = await godotParseError(code, opts);
        results.push({ check, status: problem ? 'fail' : 'pass', detail: problem ?? undefined });
      } catch (e) {
        results.push({ check, status: 'skipped', detail: (e as Error).message });
      }
      continue;
    }
    // Strip comments so "# don't use TileMap" in an explanation does not trigger a forbidden pattern.
    const body = code.replace(/#.*$/gm, '');
    const found = new RegExp(check.pattern, check.flags ?? 'm').test(body);
    const ok = check.type === 'forbidden' ? !found : found;
    results.push({ check, status: ok ? 'pass' : 'fail', detail: ok ? undefined : check.why });
  }
  return results;
}

/** A run passes only if nothing failed and at least one check was really evaluated. */
export function isPassing(results: CheckResult[]): boolean {
  return results.some((r) => r.status === 'pass') && !results.some((r) => r.status === 'fail');
}
