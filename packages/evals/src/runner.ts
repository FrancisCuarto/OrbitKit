import fs from 'node:fs/promises';
import path from 'node:path';
import { gradeAnswer, isPassing, type GradeOptions } from './graders.js';
import type { Condition, EvalTask, Provider, RunResult } from './types.js';

export async function loadTasks(dir: string): Promise<EvalTask[]> {
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.json')).sort();
  return Promise.all(files.map(async (f) => JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')) as EvalTask));
}

/** Reads a skill's SKILL.md, which is injected verbatim as the system prompt for the `with-skill` condition. */
export async function loadSkill(skillsDir: string, skillId: string): Promise<string> {
  return fs.readFile(path.join(skillsDir, skillId, 'SKILL.md'), 'utf8');
}

export interface RunOptions {
  provider: Provider;
  tasks: EvalTask[];
  skillsDir: string;
  runs: number;
  concurrency: number;
  grade: GradeOptions;
  onProgress?: (done: number, total: number) => void;
}

export async function runEvals(opts: RunOptions): Promise<RunResult[]> {
  const skillText = new Map<string, string>();
  for (const id of new Set(opts.tasks.map((t) => t.skill))) skillText.set(id, await loadSkill(opts.skillsDir, id));

  const jobs: (() => Promise<RunResult>)[] = [];
  for (const task of opts.tasks) {
    for (const condition of ['baseline', 'with-skill'] as Condition[]) {
      for (let run = 1; run <= opts.runs; run++) {
        jobs.push(async () => {
          const started = Date.now();
          try {
            const system = condition === 'with-skill' ? skillText.get(task.skill) : undefined;
            const completion = await opts.provider.complete({ system, prompt: task.prompt });
            const checks = await gradeAnswer(completion.text, task.checks, opts.grade);
            return {
              taskId: task.id, skill: task.skill, condition, run,
              passed: isPassing(checks), checks, usage: completion.usage,
              latencyMs: Date.now() - started, output: completion.text
            };
          } catch (e) {
            return {
              taskId: task.id, skill: task.skill, condition, run, passed: false, checks: [],
              usage: { inputTokens: 0, outputTokens: 0 }, latencyMs: Date.now() - started,
              output: '', error: (e as Error).message
            };
          }
        });
      }
    }
  }

  const results: RunResult[] = new Array(jobs.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await jobs[i]();
      opts.onProgress?.(++done, jobs.length);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, opts.concurrency) }, worker));
  return results;
}
