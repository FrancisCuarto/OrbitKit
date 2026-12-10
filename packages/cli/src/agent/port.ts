import fs from 'node:fs/promises';
import path from 'node:path';
import { godotParserCheck, lintGodot3Patterns, formatDiagnostics, type Diagnostic } from '../mcp/gdscriptCheck.js';
import { formatClassRef, formatSearch, getGodotDocs } from '../mcp/godotDocs.js';
import type { AgentModel, ToolCall, ToolResult, ToolSpec } from './models.js';

/**
 * `vgskillframe port`: an agent that ports a Godot 3 script to Godot 4. It drafts, checks its draft with
 * the same tools the MCP server exposes (Godot 3 rules + the real Godot parser + the class reference),
 * and may only finish through `submit_port`, which re-runs the checks and rejects drafts with errors.
 */

export interface CheckOutcome {
  errors: Diagnostic[];
  warnings: Diagnostic[];
  parserRan: boolean;
  parserNote?: string;
}

export interface PortOptions {
  /** File name shown to the model (helps it keep class_name / extends consistent). */
  fileName: string;
  maxSteps?: number;
  godotBin?: string;
  /** Without tools: one request, the reply's code block is checked. Used as the eval baseline. */
  noTools?: boolean;
  /** Called after each step, for progress output. */
  onStep?: (e: TraceEvent) => void;
}

export interface TraceEvent {
  step: number;
  kind: 'model' | 'tool';
  name?: string;
  arg?: string;
  ok?: boolean;
  ms: number;
  chars?: number;
  inputTokens?: number;
  outputTokens?: number;
  stop?: string;
}

export interface PortResult {
  model: string;
  accepted: boolean;
  code: string | null;
  /** Errors left in the final code (empty when accepted). */
  remaining: Diagnostic[];
  parserRan: boolean;
  steps: number;
  toolCalls: number;
  submits: number;
  inputTokens: number;
  outputTokens: number;
  ms: number;
  stopReason: string;
  notes?: string;
  trace: TraceEvent[];
}

export async function checkGdscript(code: string, godotBin?: string): Promise<CheckOutcome> {
  const rules = lintGodot3Patterns(code);
  const parser = await godotParserCheck(code, { godotBin, timeoutMs: 60_000 });
  const all = [...rules, ...parser.diagnostics];
  return {
    errors: all.filter((d) => d.severity === 'error'),
    warnings: all.filter((d) => d.severity === 'warning'),
    parserRan: parser.ran,
    parserNote: parser.ran ? undefined : parser.reason
  };
}

const formatCheck = (c: CheckOutcome) =>
  [
    c.errors.length || c.warnings.length ? formatDiagnostics([...c.errors, ...c.warnings]) : 'No problems found.',
    c.parserRan ? 'Godot parser: ran.' : `Godot parser: skipped (${c.parserNote}). Only the Godot 3 rules were checked.`
  ].join('\n');

export const PORT_TOOLS: ToolSpec[] = [
  {
    name: 'gdscript_check',
    description:
      'Checks a full GDScript file for Godot 3 syntax that breaks in Godot 4 and runs the real Godot 4 parser. Returns diagnostics with line numbers, or "No problems found."',
    parameters: { type: 'object', properties: { code: { type: 'string', description: 'The complete script' } }, required: ['code'], additionalProperties: false }
  },
  {
    name: 'godot_docs_search',
    description: 'Searches the official Godot 4 class reference. Use it whenever you are not sure of the Godot 4 name or signature of an API.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Words or API names, e.g. "KinematicBody2D move_and_slide"' },
        class: { type: 'string', description: 'Optional: only this class and its parents' }
      },
      required: ['query'],
      additionalProperties: false
    }
  },
  {
    name: 'godot_class_ref',
    description: 'Exact Godot 4 signature and description of a class, or of one member when `member` is given.',
    parameters: {
      type: 'object',
      properties: { class: { type: 'string' }, member: { type: 'string' } },
      required: ['class'],
      additionalProperties: false
    }
  },
  {
    name: 'submit_port',
    description:
      'Submit the final Godot 4 script. It is checked again; if any error remains it is rejected with the errors and you must fix them and submit again.',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The complete Godot 4 script' },
        notes: { type: 'string', description: 'One or two sentences on behaviour changes the user should know about' }
      },
      required: ['code'],
      additionalProperties: false
    }
  }
];

const SYSTEM = `You port GDScript from Godot 3 to Godot 4.x.

Keep the behaviour, names, comments and structure of the original. Change only what Godot 4 requires (renamed classes and methods, annotations, signals and await, typed APIs, CharacterBody velocity, FileAccess/DirAccess, TileMapLayer, and so on). Do not add features.

Work like this: write a full draft, run gdscript_check on it, fix every error it reports, and look up any API you are unsure about with godot_docs_search or godot_class_ref instead of guessing. When the check is clean, call submit_port with the complete script. You are only done when submit_port accepts the script.`;

const BASELINE_SYSTEM = `You port GDScript from Godot 3 to Godot 4.x. Keep the behaviour, names, comments and structure of the original and change only what Godot 4 requires. Reply with the complete Godot 4 script in one \`\`\`gdscript code block.`;

const userPrompt = (fileName: string, code: string) => `Port ${fileName} to Godot 4.\n\n\`\`\`gdscript\n${code.replace(/\s+$/, '')}\n\`\`\``;

export function extractCodeBlock(text: string): string | null {
  const blocks = [...text.matchAll(/```(?:gdscript|gd)?\s*\n([\s\S]*?)```/g)].map((m) => m[1]);
  if (!blocks.length) return null;
  return blocks.sort((a, b) => b.length - a.length)[0].replace(/\s+$/, '') + '\n';
}

function argSummary(call: ToolCall): string {
  const i = call.input;
  if (typeof i.query === 'string') return i.query.slice(0, 80);
  if (typeof i.class === 'string') return [i.class, i.member].filter(Boolean).join('.');
  if (typeof i.code === 'string') return `<${i.code.split('\n').length} lines>`;
  return '';
}

export async function portScript(model: AgentModel, source: string, opts: PortOptions): Promise<PortResult> {
  const t0 = Date.now();
  const maxSteps = opts.maxSteps ?? 15;
  const trace: TraceEvent[] = [];
  const emit = (e: TraceEvent) => {
    trace.push(e);
    opts.onStep?.(e);
  };
  const result: PortResult = {
    model: model.id,
    accepted: false,
    code: null,
    remaining: [],
    parserRan: false,
    steps: 0,
    toolCalls: 0,
    submits: 0,
    inputTokens: 0,
    outputTokens: 0,
    ms: 0,
    stopReason: 'max_steps',
    trace
  };
  const docs = () => getGodotDocs();

  model.start(opts.noTools ? BASELINE_SYSTEM : SYSTEM, userPrompt(opts.fileName, source), opts.noTools ? [] : PORT_TOOLS);
  let pending: ToolResult[] | undefined;
  let lastDraft: string | null = null;

  for (let step = 1; step <= maxSteps; step++) {
    const ts = Date.now();
    const turn = await model.step(pending);
    result.steps = step;
    result.inputTokens += turn.inputTokens;
    result.outputTokens += turn.outputTokens;
    emit({ step, kind: 'model', ms: Date.now() - ts, inputTokens: turn.inputTokens, outputTokens: turn.outputTokens, stop: turn.stop });

    if (turn.stop !== 'tool_use' || opts.noTools) {
      // The model stopped without an accepted submit: grade whatever code it left behind.
      result.stopReason = turn.stop === 'end' && !opts.noTools ? 'ended_without_submit' : turn.stop;
      const code = extractCodeBlock(turn.text) ?? lastDraft;
      if (code) {
        const check = await checkGdscript(code, opts.godotBin);
        Object.assign(result, { code, remaining: check.errors, parserRan: check.parserRan, accepted: check.errors.length === 0 });
        if (opts.noTools) result.stopReason = 'baseline';
      }
      break;
    }

    pending = [];
    let done = false;
    for (const call of turn.calls) {
      const tt = Date.now();
      result.toolCalls++;
      let content: string;
      let isError = false;
      try {
        switch (call.name) {
          case 'gdscript_check': {
            const code = String(call.input.code ?? '');
            lastDraft = code;
            content = formatCheck(await checkGdscript(code, opts.godotBin));
            break;
          }
          case 'godot_docs_search': {
            const q = String(call.input.query ?? '');
            const className = typeof call.input.class === 'string' && docs().getClass(call.input.class) ? call.input.class : undefined;
            content = formatSearch(docs(), q, docs().search(q, { limit: 6, className }));
            break;
          }
          case 'godot_class_ref': {
            const r = formatClassRef(docs(), String(call.input.class ?? ''), typeof call.input.member === 'string' ? call.input.member : undefined);
            content = r.text.length > 6000 ? r.text.slice(0, 6000) + '\n…(truncated; ask for a specific member)' : r.text;
            isError = !r.ok;
            break;
          }
          case 'submit_port': {
            result.submits++;
            const code = String(call.input.code ?? '');
            lastDraft = code;
            const check = await checkGdscript(code, opts.godotBin);
            Object.assign(result, { code, remaining: check.errors, parserRan: check.parserRan });
            if (check.errors.length === 0) {
              result.accepted = true;
              result.notes = typeof call.input.notes === 'string' ? call.input.notes : undefined;
              result.stopReason = 'accepted';
              content = 'Accepted.';
              done = true;
            } else {
              content = `Rejected: fix these errors and submit again.\n${formatCheck(check)}`;
              isError = true;
            }
            break;
          }
          default:
            content = `Unknown tool "${call.name}".`;
            isError = true;
        }
      } catch (e) {
        content = `Tool failed: ${(e as Error).message}`;
        isError = true;
      }
      pending.push({ id: call.id, content, isError });
      emit({ step, kind: 'tool', name: call.name, arg: argSummary(call), ok: !isError, ms: Date.now() - tt, chars: content.length });
    }
    if (done) break;
  }

  result.ms = Date.now() - t0;
  return result;
}

/** Saves a run trace to <project>/.devdock/agent-runs/ for later inspection. */
export async function saveTrace(projectRoot: string, file: string, res: PortResult): Promise<string> {
  const dir = path.join(projectRoot, '.devdock', 'agent-runs');
  await fs.mkdir(dir, { recursive: true });
  const out = path.join(dir, `port-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  const { code: _code, ...rest } = res;
  await fs.writeFile(out, JSON.stringify({ file, ...rest }, null, 2));
  return out;
}
