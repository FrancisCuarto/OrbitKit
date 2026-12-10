import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { portScript, extractCodeBlock, checkGdscript } from '../agent/port.js';
import { OpenAICompatibleModel, createAgentModel, type AgentModel, type StepResult, type ToolResult, type ToolSpec } from '../agent/models.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const HEALTH_G3 = fs.readFileSync(path.join(here, '../../evals/port-tasks/health.gd'), 'utf8');

const HEALTH_G4 = `extends Node

signal health_changed(value)
signal died

@export var max_health = 100
var health = 100:
\tset = set_health

func set_health(value):
\thealth = clamp(value, 0, max_health)
\thealth_changed.emit(health)
\tif health == 0:
\t\tdied.emit()

func damage(amount):
\tself.health -= amount
`;

/** Replays a fixed list of turns and records what the agent sent back. */
class ScriptedModel implements AgentModel {
  readonly id = 'scripted/test';
  received: (ToolResult[] | undefined)[] = [];
  tools: ToolSpec[] = [];
  constructor(private readonly turns: Partial<StepResult>[]) {}
  start(_s: string, _u: string, tools: ToolSpec[]) {
    this.tools = tools;
  }
  async step(results?: ToolResult[]): Promise<StepResult> {
    this.received.push(results);
    const t = this.turns.shift() ?? { stop: 'end' };
    return { text: '', calls: [], stop: 'end', inputTokens: 100, outputTokens: 50, ...t } as StepResult;
  }
}

describe('port agent', () => {
  it('only finishes through an accepted submit_port, rejecting drafts with errors', async () => {
    const model = new ScriptedModel([
      { stop: 'tool_use', calls: [{ id: 'a', name: 'gdscript_check', input: { code: HEALTH_G3 } }] },
      { stop: 'tool_use', calls: [{ id: 'b', name: 'godot_docs_search', input: { query: 'setget property setter' } }] },
      { stop: 'tool_use', calls: [{ id: 'c', name: 'submit_port', input: { code: HEALTH_G3.replace('export var', '@export var') } }] },
      { stop: 'tool_use', calls: [{ id: 'd', name: 'submit_port', input: { code: HEALTH_G4, notes: 'setget became a property setter.' } }] }
    ]);
    const res = await portScript(model, HEALTH_G3, { fileName: 'health.gd' });
    expect(model.tools.map((t) => t.name)).toEqual(['gdscript_check', 'godot_docs_search', 'godot_class_ref', 'submit_port']);
    expect(res.accepted).toBe(true);
    expect(res.stopReason).toBe('accepted');
    expect(res.submits).toBe(2);
    expect(res.toolCalls).toBe(4);
    expect(res.steps).toBe(4);
    expect(res.inputTokens).toBe(400);
    expect(res.code).toBe(HEALTH_G4);
    expect(res.notes).toMatch(/setter/);
    // What the model saw: check errors, docs, then a rejection.
    expect(model.received[1]![0].content).toMatch(/setget/);
    expect(model.received[3]![0]).toMatchObject({ isError: true });
    expect(model.received[3]![0].content).toMatch(/^Rejected/);
    expect(res.trace.filter((e) => e.kind === 'tool').map((e) => `${e.name}:${e.ok}`)).toEqual([
      'gdscript_check:true',
      'godot_docs_search:true',
      'submit_port:false',
      'submit_port:true'
    ]);
  }, 120_000);

  it('grades the last draft when the model stops without submitting', async () => {
    const model = new ScriptedModel([
      { stop: 'tool_use', calls: [{ id: 'a', name: 'gdscript_check', input: { code: HEALTH_G3 } }] },
      { stop: 'end', text: 'I think this is fine.' }
    ]);
    const res = await portScript(model, HEALTH_G3, { fileName: 'health.gd' });
    expect(res.accepted).toBe(false);
    expect(res.stopReason).toBe('ended_without_submit');
    expect(res.remaining.length).toBeGreaterThan(0);
  }, 120_000);

  it('baseline mode sends no tools and checks the reply code block', async () => {
    const model = new ScriptedModel([{ stop: 'end', text: `Here it is:\n\`\`\`gdscript\n${HEALTH_G4}\`\`\`` }]);
    const res = await portScript(model, HEALTH_G3, { fileName: 'health.gd', noTools: true });
    expect(model.tools).toEqual([]);
    expect(res.stopReason).toBe('baseline');
    expect(res.accepted).toBe(true);
  }, 120_000);

  it('extracts the longest code block', () => {
    expect(extractCodeBlock('a\n```gdscript\nx\n```\n```\nlonger\ncode\n```')).toBe('longer\ncode\n');
    expect(extractCodeBlock('no code')).toBeNull();
  });

  it('checks every eval task as broken in Godot 4 (rules alone)', async () => {
    const dir = path.join(here, '../../evals/port-tasks');
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.gd'))) {
      const c = await checkGdscript(fs.readFileSync(path.join(dir, f), 'utf8'), '/nonexistent/godot');
      expect(c.errors.length, f).toBeGreaterThan(0);
    }
  });
});

describe('agent models', () => {
  it('speaks OpenAI-compatible function calling and retries 429s', async () => {
    const bodies: any[] = [];
    let n = 0;
    const fakeFetch = (async (_url: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body));
      n++;
      if (n === 1) return new Response('slow down', { status: 429, headers: { 'retry-after': '0' } });
      if (n === 2)
        return Response.json({
          choices: [{ finish_reason: 'tool_calls', message: { content: null, tool_calls: [{ id: 't1', function: { name: 'gdscript_check', arguments: '{"code":"x"}' }, extra_content: { google: { thought_signature: 'sig' } } }] } }],
          usage: { prompt_tokens: 10, completion_tokens: 5 }
        });
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: '<think>hm</think>Done.' } }] });
    }) as unknown as typeof fetch;
    const m = new OpenAICompatibleModel('groq', 'https://example.test/v1', 'm', 'k', fakeFetch);
    m.start('sys', 'port this', [{ name: 'gdscript_check', description: 'd', parameters: { type: 'object' } }]);
    const first = await m.step();
    expect(first).toMatchObject({ stop: 'tool_use', calls: [{ id: 't1', name: 'gdscript_check', input: { code: 'x' } }], inputTokens: 10 });
    const second = await m.step([{ id: 't1', content: 'No problems found.' }]);
    expect(second).toMatchObject({ stop: 'end', text: 'Done.' });
    expect(bodies[0].tools[0]).toMatchObject({ type: 'function', function: { name: 'gdscript_check' } });
    const last = bodies[2].messages;
    expect(last.at(-2)).toMatchObject({ role: 'assistant', tool_calls: [{ id: 't1', extra_content: { google: { thought_signature: 'sig' } } }] });
    expect(last.at(-1)).toEqual({ role: 'tool', tool_call_id: 't1', content: 'No problems found.' });
  });

  it('stops at once on a daily quota instead of burning retries', async () => {
    let calls = 0;
    const fakeFetch = (async () => {
      calls++;
      return new Response('{"error":{"details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}}', { status: 429 });
    }) as unknown as typeof fetch;
    const m = new OpenAICompatibleModel('gemini', 'https://example.test/v1', 'g', 'k', fakeFetch);
    m.start('s', 'u', []);
    await expect(m.step()).rejects.toThrow(/daily quota exhausted/);
    expect(calls).toBe(1);
  });

  it('validates provider configuration from the environment', () => {
    expect(createAgentModel({ provider: 'anthropic' }, {}).id).toBe('anthropic/claude-opus-5-5');
    expect(() => createAgentModel({ provider: 'groq', model: 'x' }, {})).toThrow(/GROQ_API_KEY/);
    expect(createAgentModel({ provider: 'ollama', model: 'qwen2.5-coder' }, {}).id).toBe('ollama/qwen2.5-coder');
    expect(() => createAgentModel({ provider: 'nope', model: 'x' }, {})).toThrow(/Unknown provider/);
  });
});
