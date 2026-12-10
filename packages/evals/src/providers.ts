import type { Completion, Provider } from './types.js';

type Args = { system?: string; prompt: string };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * POST JSON with retries on 429/5xx. Honors `Retry-After` (seconds), which is how free tiers
 * tell you to slow down; otherwise backs off exponentially. Never logs headers or bodies with keys.
 */
async function postJson(url: string, headers: Record<string, string>, body: unknown, retries = 4): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body)
    });
    if ((res.status === 429 || res.status >= 500) && attempt < retries) {
      const retryAfter = Number(res.headers.get('retry-after'));
      const wait = Number.isFinite(retryAfter) && retryAfter >= 0 ? retryAfter * 1000 : 1000 * 2 ** attempt;
      await sleep(Math.min(wait, 60_000));
      continue;
    }
    return res;
  }
}

async function failure(name: string, res: Response): Promise<Error> {
  return new Error(`${name} API ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

/** Calls the Anthropic Messages API directly with the user's own key. */
export class AnthropicProvider implements Provider {
  readonly name: string;
  constructor(private readonly apiKey: string, private readonly model: string, private readonly maxTokens = 2048, private readonly baseUrl = 'https://api.anthropic.com') {
    this.name = `anthropic:${model}`;
  }

  async complete({ system, prompt }: Args): Promise<Completion> {
    const res = await postJson(
      `${this.baseUrl}/v1/messages`,
      { 'x-api-key': this.apiKey, 'anthropic-version': '2023-06-01' },
      {
        model: this.model,
        max_tokens: this.maxTokens,
        temperature: 0,
        ...(system ? { system } : {}),
        messages: [{ role: 'user', content: prompt }]
      }
    );
    if (!res.ok) throw await failure('Anthropic', res);
    const data = (await res.json()) as {
      content: { type: string; text?: string }[];
      usage: { input_tokens: number; output_tokens: number };
    };
    return {
      text: data.content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join(''),
      usage: { inputTokens: data.usage.input_tokens, outputTokens: data.usage.output_tokens }
    };
  }
}

/** Removes `<think>…</think>` blocks that reasoning models emit, so they are never graded as code. */
export function stripReasoning(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

/**
 * Any server speaking OpenAI's `/chat/completions` dialect: OpenAI, Gemini, Groq, OpenRouter,
 * Mistral, Cerebras, Together, DeepSeek, Ollama, LM Studio, vLLM…
 */
export class OpenAICompatibleProvider implements Provider {
  readonly name: string;
  // Newer/reasoning models reject some classic params; we adapt on the first 400 and remember it.
  private sendTemperature = true;
  private tokenParam: 'max_tokens' | 'max_completion_tokens' = 'max_tokens';

  constructor(
    label: string,
    private readonly baseUrl: string,
    private readonly apiKey: string | undefined,
    private readonly model: string,
    private readonly maxTokens = 2048
  ) {
    this.name = `${label}:${model}`;
  }

  async complete({ system, prompt }: Args): Promise<Completion> {
    const messages = [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }];
    for (let adapt = 0; adapt < 3; adapt++) {
      const res = await postJson(
        `${this.baseUrl.replace(/\/$/, '')}/chat/completions`,
        this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {},
        {
          model: this.model,
          messages,
          [this.tokenParam]: this.maxTokens,
          ...(this.sendTemperature ? { temperature: 0 } : {})
        }
      );
      if (res.status === 400) {
        const body = await res.text();
        if (this.sendTemperature && /temperature/i.test(body)) { this.sendTemperature = false; continue; }
        if (this.tokenParam === 'max_tokens' && /max_completion_tokens/i.test(body)) { this.tokenParam = 'max_completion_tokens'; continue; }
        throw new Error(`${this.name} API 400: ${body.slice(0, 300)}`);
      }
      if (!res.ok) throw await failure(this.name, res);
      const data = (await res.json()) as {
        choices?: { message?: { content?: string | null } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const text = stripReasoning(data.choices?.[0]?.message?.content ?? '');
      return { text, usage: { inputTokens: data.usage?.prompt_tokens ?? 0, outputTokens: data.usage?.completion_tokens ?? 0 } };
    }
    throw new Error(`${this.name}: could not find request parameters this model accepts`);
  }
}

/** Spaces requests out to stay under a requests-per-minute cap (free tiers are typically 10–30 RPM). */
export class ThrottledProvider implements Provider {
  readonly name: string;
  private nextSlot = 0;
  constructor(private readonly inner: Provider, private readonly rpm: number) {
    this.name = inner.name;
  }
  async complete(args: Args): Promise<Completion> {
    const interval = 60_000 / this.rpm;
    const now = Date.now();
    const slot = Math.max(now, this.nextSlot);
    this.nextSlot = slot + interval; // reserved synchronously, so concurrent callers queue correctly
    if (slot > now) await sleep(slot - now);
    return this.inner.complete(args);
  }
}

/** Deterministic offline provider for tests and `--dry-run`; never touches the network. */
export class MockProvider implements Provider {
  readonly name = 'mock';
  constructor(private readonly reply: (args: Args) => string) {}
  async complete(args: Args): Promise<Completion> {
    const text = this.reply(args);
    return { text, usage: { inputTokens: Math.ceil(((args.system?.length ?? 0) + args.prompt.length) / 4), outputTokens: Math.ceil(text.length / 4) } };
  }
}

export interface Preset { baseUrl: string; keyEnv?: string; note: string }

/** Endpoints and env var names only. Model ids change too often to hard-code: pass --model. */
export const PRESETS: Record<string, Preset> = {
  openai: { baseUrl: 'https://api.openai.com/v1', keyEnv: 'OPENAI_API_KEY', note: 'paid' },
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', keyEnv: 'GEMINI_API_KEY', note: 'free tier via Google AI Studio' },
  groq: { baseUrl: 'https://api.groq.com/openai/v1', keyEnv: 'GROQ_API_KEY', note: 'free tier' },
  openrouter: { baseUrl: 'https://openrouter.ai/api/v1', keyEnv: 'OPENROUTER_API_KEY', note: 'several models with a ":free" suffix' },
  mistral: { baseUrl: 'https://api.mistral.ai/v1', keyEnv: 'MISTRAL_API_KEY', note: 'free experimentation tier' },
  cerebras: { baseUrl: 'https://api.cerebras.ai/v1', keyEnv: 'CEREBRAS_API_KEY', note: 'free tier' },
  together: { baseUrl: 'https://api.together.xyz/v1', keyEnv: 'TOGETHER_API_KEY', note: 'paid' },
  deepseek: { baseUrl: 'https://api.deepseek.com/v1', keyEnv: 'DEEPSEEK_API_KEY', note: 'paid, cheap' },
  ollama: { baseUrl: 'http://localhost:11434/v1', note: 'local and free, no key' },
  lmstudio: { baseUrl: 'http://localhost:1234/v1', note: 'local and free, no key' }
};

export interface ProviderConfig {
  provider: string;
  model: string;
  baseUrl?: string;
  /** Name of the env var holding the key. The key itself is never accepted as a CLI flag (shell history). */
  keyEnv?: string;
  maxTokens?: number;
  rpm?: number;
  env?: NodeJS.ProcessEnv;
}

export function createProvider(cfg: ProviderConfig): Provider {
  const env = cfg.env ?? process.env;
  let p: Provider;
  if (cfg.provider === 'anthropic') {
    const key = env[cfg.keyEnv ?? 'ANTHROPIC_API_KEY'];
    if (!key) throw new Error(`Set ${cfg.keyEnv ?? 'ANTHROPIC_API_KEY'} (your own key) or use --dry-run.`);
    p = new AnthropicProvider(key, cfg.model, cfg.maxTokens, cfg.baseUrl);
  } else {
    const preset = PRESETS[cfg.provider];
    const baseUrl = cfg.baseUrl ?? preset?.baseUrl;
    if (!baseUrl) throw new Error(`Unknown provider "${cfg.provider}". Use one of: anthropic, ${Object.keys(PRESETS).join(', ')} — or pass --base-url for any OpenAI-compatible server.`);
    const keyEnv = cfg.keyEnv ?? preset?.keyEnv;
    const key = keyEnv ? env[keyEnv] : undefined;
    const local = !!preset && !preset.keyEnv;
    if (keyEnv && !key && !local) throw new Error(`Set ${keyEnv} with your ${cfg.provider} API key.`);
    p = new OpenAICompatibleProvider(cfg.provider, baseUrl, key, cfg.model, cfg.maxTokens);
  }
  return cfg.rpm ? new ThrottledProvider(p, cfg.rpm) : p;
}
