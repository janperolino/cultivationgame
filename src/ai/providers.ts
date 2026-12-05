// The providers going in can call (OpenRouter, Anthropic, OpenAI): their names, where a key comes
// from, a short curated list of models with the default first, and list prices for the two that
// don't report a call's cost themselves. The models and prices were checked against the providers'
// docs on 2026-12-05; a model typed by hand is called as typed, and costs 0 on the meter when it
// isn't in the list.

export const PROVIDER_IDS = ['openrouter', 'anthropic', 'openai'] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

/** US dollars per million tokens. */
export interface Price {
  input: number;
  output: number;
  /** Reading a cached prompt prefix. */
  cachedInput: number;
  /** Writing one, where the provider bills it (Anthropic: 1.25× input for five minutes). */
  cacheWrite?: number;
}

export interface ModelChoice {
  id: string;
  name: string;
  /** Unset for OpenRouter, which reports each call's cost. */
  price?: Price;
}

export interface ProviderInfo {
  id: ProviderId;
  name: string;
  /** The `.env.local` name the Node scripts read the key from. */
  env: string;
  placeholder: string;
  /** The curated models, the default first. */
  models: ModelChoice[];
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    env: 'OPENROUTER_API_KEY',
    placeholder: 'sk-or-…',
    models: [
      // The game was tuned on GLM 5.2 (P0.3, P3.8): its role settings, hosts and prompts.
      { id: 'z-ai/glm-5.2', name: 'GLM 5.2 (tuned for)' },
      { id: 'anthropic/claude-sonnet-5.5', name: 'Claude Sonnet 5.5' },
      { id: 'openai/gpt-6.2-sol', name: 'GPT-6.2 Sol' },
    ],
  },
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic',
    env: 'ANTHROPIC_API_KEY',
    placeholder: 'sk-ant-…',
    models: [
      {
        id: 'claude-sonnet-5-5',
        name: 'Claude Sonnet 5.5',
        price: { input: 2, output: 10, cachedInput: 0.1, cacheWrite: 2.5 },
      },
      {
        id: 'claude-opus-5-5',
        name: 'Claude Opus 5.5',
        price: { input: 4, output: 20, cachedInput: 0.2, cacheWrite: 5 },
      },
      {
        id: 'claude-haiku-5-5',
        name: 'Claude Haiku 5.5 (cheapest)',
        price: { input: 0.1, output: 0.5, cachedInput: 0.01, cacheWrite: 0.125 },
      },
    ],
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    env: 'OPENAI_API_KEY',
    placeholder: 'sk-…',
    models: [
      // OpenAI's page lists no cached-input price for these; a tenth of input is a guess.
      { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', price: { input: 2, output: 10, cachedInput: 0.2 } },
      {
        id: 'gpt-6.2-astra',
        name: 'GPT-6.2 Astra',
        price: { input: 8, output: 40, cachedInput: 0.8 },
      },
      {
        id: 'gpt-6.1-terra',
        name: 'GPT-6.1 Terra',
        price: { input: 1, output: 5, cachedInput: 0.1 },
      },
      {
        id: 'gpt-6-luna',
        name: 'GPT-6 Luna (cheapest)',
        price: { input: 0.1, output: 0.5, cachedInput: 0.01 },
      },
    ],
  },
};

export const isProviderId = (x: unknown): x is ProviderId =>
  typeof x === 'string' && (PROVIDER_IDS as readonly string[]).includes(x);

export const defaultModel = (p: ProviderId): string => PROVIDERS[p].models[0]!.id;

/** What one call cost at list price, or 0 for a model the list doesn't know. */
export function priceCall(
  provider: ProviderId,
  model: string,
  u: {
    promptTokens: number;
    cachedTokens: number;
    cacheWriteTokens: number;
    completionTokens: number;
  },
): number {
  const price = PROVIDERS[provider].models.find((m) => m.id === model)?.price;
  if (!price) return 0;
  // promptTokens counts every prompt token, cached and written ones among them.
  const fresh = Math.max(0, u.promptTokens - u.cachedTokens - u.cacheWriteTokens);
  const write = price.cacheWrite ?? price.input;
  return (
    (fresh * price.input +
      u.cachedTokens * price.cachedInput +
      u.cacheWriteTokens * write +
      u.completionTokens * price.output) /
    1_000_000
  );
}
