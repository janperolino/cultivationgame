// Anthropic's Messages API straight from the browser (or Node): fetch plus server-sent events, no
// SDK, the same shape as openrouter.ts. The browser needs `anthropic-dangerous-direct-browser-access`
// with the player's own key. API version 2026-10-21: no temperature (it is a 400 there), the reply's
// JSON through `output_config.format`, and thinking steered by effort, since the current models
// can't turn it off (Sonnet 5.5 can, with `between_tools`). Anthropic reports no cost, so the call
// is priced from providers.ts.
import {
  postStream,
  ProviderError,
  type ChatMessage,
  type ChatOptions,
  type ChatProvider,
  type ChatRequest,
  type ChatResult,
} from './openrouter.ts';
import { defaultModel, priceCall } from './providers.ts';

export const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
export const ANTHROPIC_VERSION = '2026-10-21';
/** Server-side refusal fallbacks, for the models that take `fallbacks: "default"`. */
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

export class AnthropicError extends ProviderError {
  constructor(status: number, body: string) {
    super('Anthropic', status, body);
    this.name = 'AnthropicError';
  }
}

/** Room for thinking on top of the role's reply, which `max_tokens` counts too. */
const THINKING_ROOM = 8000;

const takesFallbacks = (model: string) =>
  /^claude-(sonnet-5-5|opus-5-5|opus-5|fable-5)/.test(model);
/** Only Sonnet 5.5 can turn thinking off; the rest think at low effort instead. */
const canStopThinking = (model: string) => model.startsWith('claude-sonnet-5-5');

/** JSON Schema keywords structured outputs refuse; Zod still checks them on the reply. */
const UNSUPPORTED = new Set([
  'minLength',
  'maxLength',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minItems',
  'maxItems',
  'uniqueItems',
  'pattern',
]);

/** A schema with the keywords Anthropic's structured outputs don't take left out. */
export function plainSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(plainSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema)) {
    if (UNSUPPORTED.has(k)) continue;
    // Under `properties` the keys are field names, never keywords: keep them all.
    out[k] =
      k === 'properties' && v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).map(([name, s]) => [name, plainSchema(s)]))
        : plainSchema(v);
  }
  return out;
}

/**
 * The system messages go up top as blocks, the last one marked for the prompt cache (the fixed text
 * comes first, so it caches); the rest stay as turns.
 */
function split(messages: ChatMessage[]) {
  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => ({ type: 'text', text: m.content }) as Record<string, unknown>);
  if (system.length) system[system.length - 1]!.cache_control = { type: 'ephemeral' };
  const turns = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role, content: m.content }));
  return { system, turns };
}

/** The Messages request body for one of the game's chat requests. */
export function buildAnthropicBody(request: ChatRequest): Record<string, unknown> {
  const model = request.model ?? defaultModel('anthropic');
  const { system, turns } = split(request.messages);
  const max = request.max_tokens ?? 600;
  const thinking =
    !!request.reasoning && 'enabled' in request.reasoning
      ? request.reasoning.enabled
      : !!request.reasoning && 'effort' in request.reasoning && request.reasoning.effort !== 'none';
  const body: Record<string, unknown> = { model, stream: true, messages: turns };
  if (system.length) body.system = system;
  const output: Record<string, unknown> = {};
  if (thinking) {
    // Adaptive thinking, the default on every current model.
    body.max_tokens = max + THINKING_ROOM;
  } else if (canStopThinking(model)) {
    body.thinking = { type: 'between_tools' };
    body.max_tokens = max;
  } else {
    output.effort = 'low';
    body.max_tokens = max + THINKING_ROOM;
  }
  if (request.response_format) {
    output.format = {
      type: 'json_schema',
      schema: plainSchema(request.response_format.json_schema.schema),
    };
  }
  if (Object.keys(output).length) body.output_config = output;
  if (takesFallbacks(model)) body.fallbacks = 'default';
  return body;
}

export function anthropicHeaders(apiKey: string, model: string): Record<string, string> {
  return {
    'x-api-key': apiKey,
    'anthropic-version': ANTHROPIC_VERSION,
    'anthropic-dangerous-direct-browser-access': 'true',
    ...(takesFallbacks(model) ? { 'anthropic-beta': FALLBACK_BETA } : {}),
  };
}

interface Usage {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
}

interface Event {
  type?: string;
  message?: { id?: string; model?: string; usage?: Usage };
  delta?: { type?: string; text?: string; thinking?: string; stop_reason?: string | null };
  usage?: Usage;
  error?: { type?: string; message?: string };
}

/** Reads one Messages stream event into the result. */
export function readAnthropicEvent(raw: unknown, result: ChatResult): { text?: string } {
  const e = raw as Event;
  const u = result.usage;
  const take = (usage: Usage | undefined) => {
    if (!usage) return;
    // Anthropic's input_tokens leave out the cached and written prompt; the meter counts them all.
    if (usage.cache_read_input_tokens !== undefined) u.cachedTokens = usage.cache_read_input_tokens;
    if (usage.cache_creation_input_tokens !== undefined)
      u.cacheWriteTokens = usage.cache_creation_input_tokens;
    if (usage.input_tokens !== undefined)
      u.promptTokens = usage.input_tokens + u.cachedTokens + u.cacheWriteTokens;
    if (usage.output_tokens !== undefined) u.completionTokens = usage.output_tokens;
  };
  switch (e.type) {
    case 'message_start':
      result.id = e.message?.id ?? '';
      result.model = e.message?.model ?? '';
      result.provider = 'Anthropic';
      take(e.message?.usage);
      return {};
    case 'content_block_delta':
      if (e.delta?.type === 'thinking_delta') result.reasoning += e.delta.thinking ?? '';
      return e.delta?.type === 'text_delta' ? { text: e.delta.text ?? '' } : {};
    case 'message_delta':
      if (e.delta?.stop_reason) result.finishReason = e.delta.stop_reason;
      take(e.usage);
      return {};
    case 'error':
      // Overloaded mid-stream is a 529 at the start; treat it the same.
      throw new AnthropicError(
        e.error?.type === 'overloaded_error' ? 529 : 500,
        e.error?.message ?? '',
      );
    default:
      return {};
  }
}

/** One chat through Anthropic. */
export async function anthropicChat(
  request: ChatRequest,
  options: ChatOptions,
): Promise<ChatResult> {
  const body = buildAnthropicBody(request);
  const model = body.model as string;
  const result = await postStream(
    {
      url: ANTHROPIC_URL,
      headers: anthropicHeaders(options.apiKey, model),
      body,
      error: (status, text) => new AnthropicError(status, text),
      read: readAnthropicEvent,
    },
    options,
  );
  // The models list is keyed by the id asked for; a fallback reply is priced as that model.
  result.usage.cost = priceCall('anthropic', model, result.usage);
  return result;
}

export function anthropicProvider(defaults: ChatOptions): ChatProvider {
  return { chat: (request, options) => anthropicChat(request, { ...defaults, ...options }) };
}
