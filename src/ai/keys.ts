// Where the keys come from, one per provider, behind one small interface so M8's OpenRouter
// sign-in drops in beside these. Node scripts read `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY` and
// `OPENAI_API_KEY` from `.env.local` (`node --env-file`); the browser reads the keys typed into
// Settings, which the settings layer keeps (ui/settings.ts). Never Vite's `VITE_` env: that would
// bake a key into the build. Keys are never committed.
import { anthropicProvider } from './anthropic.ts';
import { openAiProvider } from './openai.ts';
import { openRouterProvider, type ChatOptions, type ChatProvider } from './openrouter.ts';
import { PROVIDERS, type ProviderId } from './providers.ts';

export interface KeySource {
  readonly kind: 'env' | 'typed' | 'sign-in';
  /** A provider's key now (OpenRouter's when none is named), or null: no key, no going in. */
  key(provider?: ProviderId): string | null;
}

export class NoKeyError extends Error {
  readonly provider: ProviderId;
  constructor(provider: ProviderId = 'openrouter') {
    super(`No ${PROVIDERS[provider].name} key. Add one in Settings to go in.`);
    this.name = 'NoKeyError';
    this.provider = provider;
  }
}

const clean = (k: string | null | undefined) => (k && k.trim() ? k.trim() : null);

/** The keys from the environment, for the Node scripts. */
export function envKey(env: Record<string, string | undefined>): KeySource {
  return { kind: 'env', key: (p = 'openrouter') => clean(env[PROVIDERS[p].env]) };
}

/** Keys the player typed, read fresh on every call so a new one takes at once. */
export function typedKey(read: (provider: ProviderId) => string | null | undefined): KeySource {
  return { kind: 'typed', key: (p = 'openrouter') => clean(read(p)) };
}

/** The provider and model a call goes to; an empty model means the provider's default. */
export interface AiChoice {
  provider: ProviderId;
  model?: string;
}

/** The provider's adapter, keyed. */
export function providerFor(provider: ProviderId, options: ChatOptions): ChatProvider {
  if (provider === 'anthropic') return anthropicProvider(options);
  if (provider === 'openai') return openAiProvider(options);
  return openRouterProvider(options);
}

/**
 * The chosen provider with its key, both read on every call, so a change in Settings takes at
 * once; with no choice it is OpenRouter on its default model, as before. A call with no key for
 * the chosen provider throws `NoKeyError`. A model the role asks for itself wins over the choice.
 */
export function keyedProvider(
  keys: KeySource,
  defaults: Omit<ChatOptions, 'apiKey'> = {},
  choose: () => AiChoice = () => ({ provider: 'openrouter' }),
): ChatProvider {
  return {
    chat(request, options) {
      const { provider, model } = choose();
      const apiKey = keys.key(provider);
      if (!apiKey) return Promise.reject(new NoKeyError(provider));
      const asked = request.model ?? (model?.trim() || undefined);
      return providerFor(provider, { ...defaults, apiKey }).chat(
        asked ? { ...request, model: asked } : request,
        options,
      );
    },
  };
}
