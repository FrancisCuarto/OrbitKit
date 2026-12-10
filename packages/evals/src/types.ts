export type Condition = 'baseline' | 'with-skill';

/** One automatic pass/fail rule applied to the model's GDScript answer. */
export type Check =
  | { type: 'forbidden'; pattern: string; flags?: string; why: string }
  | { type: 'required'; pattern: string; flags?: string; why: string }
  | { type: 'godot-parse'; why?: string };

export interface EvalTask {
  id: string;
  title: string;
  /** Skill id under /skills that is injected for the `with-skill` condition. */
  skill: string;
  prompt: string;
  checks: Check[];
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface Completion {
  text: string;
  usage: Usage;
}

export interface Provider {
  readonly name: string;
  complete(args: { system?: string; prompt: string }): Promise<Completion>;
}

export interface CheckResult {
  check: Check;
  /** `skipped` = could not be evaluated (e.g. Godot binary not installed); never counted as pass or fail. */
  status: 'pass' | 'fail' | 'skipped';
  detail?: string;
}

export interface RunResult {
  taskId: string;
  skill: string;
  condition: Condition;
  run: number;
  passed: boolean;
  checks: CheckResult[];
  usage: Usage;
  latencyMs: number;
  output: string;
  error?: string;
}
