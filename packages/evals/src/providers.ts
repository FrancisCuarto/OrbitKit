import type { Completion, Provider } from './types.js';

/** Calls the Anthropic Messages API directly with the user's own key (ANTHROPIC_API_KEY). */
export class AnthropicProvider implements Provider {
  readonly name: string;
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly maxTokens = 2048
  ) {
    this.name = `anthropic:${model}`;
  }

  async complete({ system, prompt }: { system?: string; prompt: string }): Promise<Completion> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: this.maxTokens,
          temperature: 0,
          ...(system ? { system } : {}),
          messages: [{ role: 'user', content: prompt }]
        })
      });
      if ((res.status === 429 || res.status >= 500) && attempt < 3) {
        await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
        continue;
      }
      if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${(await res.text()).slice(0, 300)}`);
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
}

/** Deterministic offline provider for tests and `--dry-run`; never touches the network. */
export class MockProvider implements Provider {
  readonly name = 'mock';
  constructor(private readonly reply: (args: { system?: string; prompt: string }) => string) {}
  async complete(args: { system?: string; prompt: string }): Promise<Completion> {
    const text = this.reply(args);
    return { text, usage: { inputTokens: Math.ceil(((args.system?.length ?? 0) + args.prompt.length) / 4), outputTokens: Math.ceil(text.length / 4) } };
  }
}
