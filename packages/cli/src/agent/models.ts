/**
 * Chat models with tool calling, behind one small interface so the agent loop is provider-neutral.
 * Anthropic goes through the official SDK; everything else through OpenAI-compatible function calling.
 * API keys are read from environment variables only.
 */

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema for the arguments. */
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface ToolResult {
  id: string;
  content: string;
  isError?: boolean;
}

export interface StepResult {
  text: string;
  calls: ToolCall[];
  /** Why the model stopped: it wants tools, it is done, or something ended the turn early. */
  stop: 'tool_use' | 'end' | 'refusal' | 'max_tokens' | 'other';
  inputTokens: number;
  outputTokens: number;
}

export interface AgentModel {
  /** e.g. "anthropic/claude-opus-5-5" */
  readonly id: string;
  /** Starts a new conversation. */
  start(system: string, user: string, tools: ToolSpec[]): void;
  /** Sends the pending user turn (or tool results) and returns the model's next turn. */
  step(results?: ToolResult[]): Promise<StepResult>;
}

// ---------------------------------------------------------------- Anthropic (official SDK)

export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5-5';

export class AnthropicModel implements AgentModel {
  readonly id: string;
  private client: import('@anthropic-ai/sdk').default | null = null;
  private system = '';
  private tools: import('@anthropic-ai/sdk').default.Beta.BetaTool[] = [];
  private messages: import('@anthropic-ai/sdk').default.Beta.BetaMessageParam[] = [];

  constructor(
    private readonly model = DEFAULT_ANTHROPIC_MODEL,
    private readonly effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max' = 'high'
  ) {
    this.id = `anthropic/${model}`;
  }

  start(system: string, user: string, tools: ToolSpec[]): void {
    this.system = system;
    this.tools = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters as never }));
    this.messages = [{ role: 'user', content: user }];
  }

  async step(results?: ToolResult[]): Promise<StepResult> {
    if (!this.client) {
      const { default: Anthropic } = await import('@anthropic-ai/sdk');
      // Credentials come from the environment (ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN or an `ant auth login` profile).
      this.client = new Anthropic();
    }
    if (results?.length) {
      this.messages.push({
        role: 'user',
        content: results.map((r) => ({ type: 'tool_result' as const, tool_use_id: r.id, content: r.content, is_error: r.isError || undefined }))
      });
    }
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    let res: import('@anthropic-ai/sdk').default.Beta.BetaMessage;
    try {
      res = await this.client.beta.messages.create({
      model: this.model,
      max_tokens: 16000,
      system: this.system,
      tools: this.tools,
      messages: this.messages,
      output_config: { effort: this.effort },
      // On a safety decline the API retries the same request on a fallback model it picks by category.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default'
      });
    } catch (e) {
      // Most specific first; the message is shown to the user as-is.
      if (e instanceof Anthropic.CredentialsError || e instanceof Anthropic.AuthenticationError) {
        throw new Error('Anthropic credentials missing or invalid: set ANTHROPIC_API_KEY (or run `ant auth login`).');
      }
      if (e instanceof Anthropic.NotFoundError) throw new Error(`Anthropic model "${this.model}" not found. Check --model.`);
      if (e instanceof Anthropic.RateLimitError) throw new Error('Anthropic rate limit reached. Try again in a minute.');
      if (e instanceof Anthropic.APIConnectionError) throw new Error(`Could not reach the Anthropic API: ${e.message}`);
      if (e instanceof Anthropic.APIError) throw new Error(`Anthropic API error ${e.status}: ${e.message}`);
      throw e;
    }
    // Keep the full content (thinking and fallback blocks included) so the next request replays it unchanged.
    this.messages.push({ role: 'assistant', content: res.content as never });
    const calls: ToolCall[] = [];
    let text = '';
    for (const b of res.content) {
      if (b.type === 'tool_use') calls.push({ id: b.id, name: b.name, input: (b.input ?? {}) as Record<string, unknown> });
      else if (b.type === 'text') text += b.text;
    }
    const stop: StepResult['stop'] =
      res.stop_reason === 'tool_use' ? 'tool_use' : res.stop_reason === 'end_turn' ? 'end' : res.stop_reason === 'refusal' ? 'refusal' : res.stop_reason === 'max_tokens' ? 'max_tokens' : 'other';
    return { text, calls, stop, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
  }
}

// ---------------------------------------------------------------- OpenAI-compatible (any provider)

export interface Preset {
  baseUrl: string;
  keyEnv?: string;
  note: string;
}

/** Same presets as packages/evals, so one key works for both. */
export const PRESETS: Record<string, Preset> = {
  openai: { baseUrl: 'https://api.openai.com/v1', keyEnv: 'OPENAI_API_KEY', note: 'paid' },
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', keyEnv: 'GEMINI_API_KEY', note: 'free tier via Google AI Studio' },
  groq: { baseUrl: 'https://api.groq.com/openai/v1', keyEnv: 'GROQ_API_KEY', note: 'free tier' },
  openrouter: { baseUrl: 'https://openrouter.ai/api/v1', keyEnv: 'OPENROUTER_API_KEY', note: 'several ":free" models' },
  mistral: { baseUrl: 'https://api.mistral.ai/v1', keyEnv: 'MISTRAL_API_KEY', note: 'free experimentation tier' },
  cerebras: { baseUrl: 'https://api.cerebras.ai/v1', keyEnv: 'CEREBRAS_API_KEY', note: 'free tier' },
  together: { baseUrl: 'https://api.together.xyz/v1', keyEnv: 'TOGETHER_API_KEY', note: 'paid' },
  deepseek: { baseUrl: 'https://api.deepseek.com/v1', keyEnv: 'DEEPSEEK_API_KEY', note: 'paid, cheap' },
  ollama: { baseUrl: 'http://localhost:11434/v1', note: 'local and free, no key' },
  lmstudio: { baseUrl: 'http://localhost:1234/v1', note: 'local and free, no key' }
};

type OAIMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ({ id: string; type: 'function'; function: { name: string; arguments: string } } & Record<string, unknown>)[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export class OpenAICompatibleModel implements AgentModel {
  readonly id: string;
  private tools: unknown[] = [];
  private messages: OAIMessage[] = [];

  constructor(
    private readonly provider: string,
    private readonly baseUrl: string,
    private readonly model: string,
    private readonly apiKey?: string,
    private readonly fetchImpl: typeof fetch = fetch
  ) {
    this.id = `${provider}/${model}`;
  }

  start(system: string, user: string, tools: ToolSpec[]): void {
    this.tools = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
    this.messages = [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ];
  }

  async step(results?: ToolResult[]): Promise<StepResult> {
    for (const r of results ?? []) this.messages.push({ role: 'tool', tool_call_id: r.id, content: r.isError ? `ERROR: ${r.content}` : r.content });
    let res: Response | null = null;
    const local = this.provider === 'ollama' || this.provider === 'lmstudio';
    for (let attempt = 0; attempt < 4; attempt++) {
      res = null;
      try {
        res = await this.fetchImpl(`${this.baseUrl.replace(/\/$/, '')}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}) },
          body: JSON.stringify({ model: this.model, messages: this.messages, tools: this.tools, tool_choice: 'auto', max_tokens: 8192 }),
          signal: AbortSignal.timeout(180_000)
        });
      } catch (e) {
        const err = e as Error & { cause?: { code?: string } };
        const reason = err.cause?.code ?? (err.name === 'TimeoutError' ? 'timed out after 180 s' : err.message);
        // A refused connection will not fix itself; timeouts and resets often do.
        if (err.cause?.code === 'ECONNREFUSED' || attempt === 3) {
          throw new Error(`Could not reach ${this.provider} at ${this.baseUrl} (${reason}).${local ? ' Is it running?' : ''}`);
        }
      }
      if (res && res.status !== 429 && res.status < 500) break;
      if (res?.status === 429) {
        const body = await res.clone().text();
        // Daily quotas (e.g. Gemini free tier: 20 requests per model per day) do not reset within a retry window.
        if (/PerDay/i.test(body)) {
          throw new Error(`${this.provider} daily quota exhausted for ${this.model}. Try another model or wait until it resets.`);
        }
      }
      if (attempt === 3) break;
      // Free tiers rate-limit often: honour Retry-After, else back off.
      const ra = Number(res?.headers.get('retry-after'));
      const wait = res?.headers.has('retry-after') && Number.isFinite(ra) ? ra * 1000 : 2000 * 2 ** attempt;
      await new Promise((r) => setTimeout(r, Math.min(wait, 60_000)));
    }
    if (!res || !res.ok) throw new Error(`${this.provider} HTTP ${res?.status}: ${(await res?.text())?.slice(0, 300)}`);
    const json = (await res.json()) as {
      choices: { message: { content: string | null; tool_calls?: ({ id: string; function: { name: string; arguments: string } } & Record<string, unknown>)[] }; finish_reason: string }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const choice = json.choices[0];
    const msg = choice.message;
    this.messages.push({
      role: 'assistant',
      content: msg.content ?? null,
      // Echo provider extras back unchanged: Gemini rejects the next turn without each call's `extra_content.google.thought_signature`.
      tool_calls: msg.tool_calls?.map((c) => ({ ...c, type: 'function' as const }))
    });
    const calls: ToolCall[] = (msg.tool_calls ?? []).map((c, i) => {
      let input: Record<string, unknown> = {};
      try {
        input = JSON.parse(c.function.arguments || '{}');
      } catch {
        input = { __invalid_json: c.function.arguments };
      }
      return { id: c.id || `call_${i}`, name: c.function.name, input };
    });
    const fr = choice.finish_reason;
    const stop: StepResult['stop'] = calls.length ? 'tool_use' : fr === 'length' ? 'max_tokens' : fr === 'content_filter' ? 'refusal' : 'end';
    return {
      text: (msg.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim(),
      calls,
      stop,
      inputTokens: json.usage?.prompt_tokens ?? 0,
      outputTokens: json.usage?.completion_tokens ?? 0
    };
  }
}

export interface ModelConfig {
  provider: string;
  model?: string;
  baseUrl?: string;
  keyEnv?: string;
}

export function createAgentModel(cfg: ModelConfig, env: NodeJS.ProcessEnv = process.env): AgentModel {
  if (cfg.provider === 'anthropic') return new AnthropicModel(cfg.model || DEFAULT_ANTHROPIC_MODEL);
  const preset = PRESETS[cfg.provider];
  const baseUrl = cfg.baseUrl ?? preset?.baseUrl;
  if (!baseUrl) throw new Error(`Unknown provider "${cfg.provider}". Use anthropic, ${Object.keys(PRESETS).join(', ')}, or --base-url for any OpenAI-compatible server.`);
  if (!cfg.model) throw new Error(`--model is required for ${cfg.provider} (e.g. --model llama-3.3-70b-versatile on groq).`);
  const keyEnv = cfg.keyEnv ?? preset?.keyEnv;
  const key = keyEnv ? env[keyEnv] : undefined;
  if (keyEnv && !key) throw new Error(`Set ${keyEnv} with your ${cfg.provider} API key.`);
  return new OpenAICompatibleModel(cfg.provider, baseUrl, cfg.model, key);
}
