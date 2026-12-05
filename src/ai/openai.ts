// OpenAI's Chat Completions straight from the browser (or Node) with the player's own Bearer key:
// fetch plus server-sent events, the same stream shape OpenRouter speaks, so the chunk reader is
// shared. The current GPT models all reason: `max_completion_tokens` counts the reasoning too, so
// it gets room on top, the role's "thinking off" is `reasoning_effort: low` (the lowest every one of
// them takes), and no temperature is sent. OpenAI reports no cost, so the call is priced from
// providers.ts.
import {
  postStream,
  ProviderError,
  readOpenRouterChunk,
  type ChatOptions,
  type ChatProvider,
  type ChatRequest,
  type ChatResult,
} from './openrouter.ts';
import { defaultModel, priceCall } from './providers.ts';

export const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';

export class OpenAiError extends ProviderError {
  constructor(status: number, body: string) {
    super('OpenAI', status, body);
    this.name = 'OpenAiError';
  }
}

/** Room for reasoning on top of the role's reply. */
const REASONING_ROOM = 8000;

/** The Chat Completions request body for one of the game's chat requests. */
export function buildOpenAiBody(request: ChatRequest): Record<string, unknown> {
  const r = request.reasoning;
  const effort = !r
    ? 'low'
    : 'effort' in r
      ? r.effort === 'none'
        ? 'low'
        : r.effort
      : r.enabled
        ? 'medium'
        : 'low';
  const body: Record<string, unknown> = {
    model: request.model ?? defaultModel('openai'),
    // The newer models take `developer` for what the game calls system.
    messages: request.messages.map((m) => ({
      role: m.role === 'system' ? 'developer' : m.role,
      content: m.content,
    })),
    stream: true,
    stream_options: { include_usage: true },
    max_completion_tokens: (request.max_tokens ?? 600) + REASONING_ROOM,
    reasoning_effort: effort,
  };
  if (request.response_format) body.response_format = request.response_format;
  return body;
}

/** One chat through OpenAI. */
export async function openAiChat(request: ChatRequest, options: ChatOptions): Promise<ChatResult> {
  const body = buildOpenAiBody(request);
  const model = body.model as string;
  const result = await postStream(
    {
      url: OPENAI_URL,
      headers: { Authorization: `Bearer ${options.apiKey}` },
      body,
      error: (status, text) => new OpenAiError(status, text),
      read: (raw, res) => {
        const chunk = raw as { error?: { message?: string; code?: number } };
        if (chunk.error) throw new OpenAiError(500, chunk.error.message ?? '');
        return readOpenRouterChunk(raw, res);
      },
    },
    options,
  );
  result.provider = 'OpenAI';
  result.usage.cost = priceCall('openai', model, result.usage);
  return result;
}

export function openAiProvider(defaults: ChatOptions): ChatProvider {
  return { chat: (request, options) => openAiChat(request, { ...defaults, ...options }) };
}
