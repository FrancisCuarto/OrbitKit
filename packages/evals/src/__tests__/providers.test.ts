import { describe, it, expect, afterEach } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createProvider, stripReasoning, ThrottledProvider, MockProvider } from '../providers.js';

interface Seen { auth?: string; body: Record<string, unknown> }
let server: http.Server | undefined;

/** Starts a fake OpenAI-compatible server; `script` decides each response in order. */
async function fake(script: ((seen: Seen) => { status: number; body: unknown; headers?: Record<string, string> })[]) {
  const seen: Seen[] = [];
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const s: Seen = { auth: req.headers.authorization, body: JSON.parse(raw) };
      seen.push(s);
      const r = script[Math.min(seen.length - 1, script.length - 1)](s);
      res.writeHead(r.status, { 'content-type': 'application/json', ...(r.headers ?? {}) });
      res.end(JSON.stringify(r.body));
    });
  });
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, seen };
}
const ok = (content: string) => ({ status: 200, body: { choices: [{ message: { content } }], usage: { prompt_tokens: 11, completion_tokens: 7 } } });

afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

describe('OpenAI-compatible provider', () => {
  it('sends system + user messages with a bearer key and returns text and usage', async () => {
    const { url, seen } = await fake([() => ok('var a = 1')]);
    const p = createProvider({ provider: 'custom', model: 'm', baseUrl: url, keyEnv: 'K', env: { K: 'secret' } });
    const out = await p.complete({ system: 'SYS', prompt: 'hi' });
    expect(out).toEqual({ text: 'var a = 1', usage: { inputTokens: 11, outputTokens: 7 } });
    expect(seen[0].auth).toBe('Bearer secret');
    expect(seen[0].body.messages).toEqual([{ role: 'system', content: 'SYS' }, { role: 'user', content: 'hi' }]);
  });

  it('omits the system message for the baseline condition', async () => {
    const { url, seen } = await fake([() => ok('x')]);
    await createProvider({ provider: 'custom', model: 'm', baseUrl: url }).complete({ prompt: 'hi' });
    expect(seen[0].body.messages).toEqual([{ role: 'user', content: 'hi' }]);
    expect(seen[0].auth).toBeUndefined();
  });

  it('retries on 429 honoring Retry-After', async () => {
    const { url, seen } = await fake([() => ({ status: 429, body: {}, headers: { 'retry-after': '0' } }), () => ok('done')]);
    const out = await createProvider({ provider: 'custom', model: 'm', baseUrl: url }).complete({ prompt: 'p' });
    expect(out.text).toBe('done');
    expect(seen).toHaveLength(2);
  });

  it('drops temperature and switches to max_completion_tokens when the model rejects them', async () => {
    const { url, seen } = await fake([
      () => ({ status: 400, body: { error: { message: "Unsupported value: 'temperature' does not support 0" } } }),
      () => ({ status: 400, body: { error: { message: "Use 'max_completion_tokens' instead of 'max_tokens'" } } }),
      () => ok('fine')
    ]);
    const out = await createProvider({ provider: 'custom', model: 'm', baseUrl: url }).complete({ prompt: 'p' });
    expect(out.text).toBe('fine');
    expect(seen[2].body.temperature).toBeUndefined();
    expect(seen[2].body.max_completion_tokens).toBe(2048);
    expect(seen[2].body.max_tokens).toBeUndefined();
  });

  it('surfaces other 4xx errors', async () => {
    const { url } = await fake([() => ({ status: 401, body: { error: 'bad key' } })]);
    await expect(createProvider({ provider: 'custom', model: 'm', baseUrl: url }).complete({ prompt: 'p' })).rejects.toThrow(/401/);
  });
});

describe('createProvider', () => {
  it('requires the right env var for a hosted preset and names it', () => {
    expect(() => createProvider({ provider: 'groq', model: 'm', env: {} })).toThrow(/GROQ_API_KEY/);
    expect(() => createProvider({ provider: 'anthropic', model: 'm', env: {} })).toThrow(/ANTHROPIC_API_KEY/);
  });
  it('needs no key for local presets', () => {
    expect(createProvider({ provider: 'ollama', model: 'm', env: {} }).name).toBe('ollama:m');
  });
  it('rejects unknown providers without a base url', () => {
    expect(() => createProvider({ provider: 'nope', model: 'm', env: {} })).toThrow(/Unknown provider/);
  });
});

describe('helpers', () => {
  it('strips reasoning blocks so they are never graded as code', () => {
    expect(stripReasoning('<think>use yield</think>\nvar a = 1')).toBe('var a = 1');
  });
  it('throttles concurrent callers to the configured rate', async () => {
    const p = new ThrottledProvider(new MockProvider(() => 'x'), 600); // one request per 100 ms
    const t0 = Date.now();
    await Promise.all([1, 2, 3].map(() => p.complete({ prompt: 'p' })));
    expect(Date.now() - t0).toBeGreaterThanOrEqual(190);
  });
});
