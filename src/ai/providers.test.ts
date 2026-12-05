// The provider seam: Anthropic's and OpenAI's request bodies and headers, their streams read into
// the same ChatResult OpenRouter gives, list-price costing, and keys routed to the provider chosen.
// Everything runs on fake fetches, offline and free.
import { describe, expect, it } from 'vitest';
import {
  anthropicChat,
  anthropicHeaders,
  AnthropicError,
  buildAnthropicBody,
  plainSchema,
} from './anthropic.ts';
import { keyedProvider, NoKeyError, typedKey, envKey } from './keys.ts';
import { buildOpenAiBody, openAiChat } from './openai.ts';
import type { ChatRequest } from './openrouter.ts';
import { ROLE_SETTINGS } from './call.ts';
import { priceCall } from './providers.ts';
import { interpretationJsonSchema } from './schemas.ts';
import { sseResponse } from './mock.ts';

const sse = (events: object[]) =>
  new Response(events.map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join(''), {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });

/** A fetch that records what was sent and answers with the given response. */
function recorder(response: () => Response) {
  const sent: { url: string; init: RequestInit }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url, init });
    return response();
  }) as unknown as typeof globalThis.fetch;
  return { sent, fetch };
}

const SYSTEM = { role: 'system' as const, content: 'The fixed text.' };
const USER = { role: 'user' as const, content: 'I bow to the elder.' };
const FORMAT: ChatRequest['response_format'] = {
  type: 'json_schema',
  json_schema: {
    name: 'turn',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['line', 'minimum'],
      properties: {
        line: { type: 'string', minLength: 1, maxLength: 80 },
        // A field named like a keyword stays: only keywords are dropped.
        minimum: { type: 'integer', minimum: 1, maximum: 9 },
      },
    },
  },
};

describe('Anthropic requests', () => {
  it('puts system text up top, cached, and drops temperature', () => {
    const body = buildAnthropicBody({ ...ROLE_SETTINGS.chronicler, messages: [SYSTEM, USER] });
    expect(body.model).toBe('claude-sonnet-5-5');
    expect(body.stream).toBe(true);
    expect(body.system).toEqual([
      { type: 'text', text: 'The fixed text.', cache_control: { type: 'ephemeral' } },
    ]);
    expect(body.messages).toEqual([{ role: 'user', content: 'I bow to the elder.' }]);
    expect(body).not.toHaveProperty('temperature');
    expect(body).not.toHaveProperty('provider');
    expect(body).not.toHaveProperty('reasoning');
  });

  it("turns thinking off on Sonnet 5.5 and keeps the role's max", () => {
    const body = buildAnthropicBody({ ...ROLE_SETTINGS.fight, messages: [USER] });
    expect(body.thinking).toEqual({ type: 'between_tools' });
    expect(body.max_tokens).toBe(400);
    expect(body.output_config).toBeUndefined();
  });

  it('thinks at low effort, with room, where thinking cannot be turned off', () => {
    const body = buildAnthropicBody({
      ...ROLE_SETTINGS.fight,
      model: 'claude-opus-5-5',
      messages: [USER],
    });
    expect(body).not.toHaveProperty('thinking');
    expect(body.output_config).toEqual({ effort: 'low' });
    expect(body.max_tokens).toBeGreaterThan(400);
  });

  it('lets the narrator think, as the role asks', () => {
    const body = buildAnthropicBody({ ...ROLE_SETTINGS.narrator, messages: [SYSTEM, USER] });
    expect(body).not.toHaveProperty('thinking');
    expect(body.output_config).toBeUndefined();
    expect(body.max_tokens).toBeGreaterThan(3000);
  });

  it('asks for JSON through output_config, without the keywords it refuses', () => {
    const body = buildAnthropicBody({ messages: [USER], response_format: FORMAT });
    expect(body.output_config).toEqual({
      format: {
        type: 'json_schema',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['line', 'minimum'],
          properties: { line: { type: 'string' }, minimum: { type: 'integer' } },
        },
      },
    });
    expect(body).not.toHaveProperty('response_format');
  });

  it("strips the game's real schemas of every refused keyword", () => {
    const text = JSON.stringify(plainSchema(interpretationJsonSchema));
    for (const k of ['minLength', 'maxLength', 'maximum', 'maxItems'])
      expect(text).not.toContain(`"${k}":`);
    expect(text).toContain('"additionalProperties":false');
  });

  it('opts the current Sonnet and Opus into refusal fallbacks, and Haiku not', () => {
    expect(buildAnthropicBody({ messages: [USER] }).fallbacks).toBe('default');
    expect(anthropicHeaders('k', 'claude-sonnet-5-5')['anthropic-beta']).toBe(
      'server-side-fallback-2026-07-01',
    );
    expect(buildAnthropicBody({ model: 'claude-haiku-5-5', messages: [USER] })).not.toHaveProperty(
      'fallbacks',
    );
    expect(anthropicHeaders('k', 'claude-haiku-5-5')).not.toHaveProperty('anthropic-beta');
  });

  it('sends the browser headers with the key', async () => {
    const { sent, fetch } = recorder(() => sse([{ type: 'message_stop' }]));
    await anthropicChat({ messages: [USER] }, { apiKey: 'sk-ant-test', fetch });
    expect(sent[0]!.url).toBe('https://api.anthropic.com/v1/messages');
    expect(sent[0]!.init.headers).toMatchObject({
      'x-api-key': 'sk-ant-test',
      'anthropic-version': '2026-10-21',
      'anthropic-dangerous-direct-browser-access': 'true',
      'Content-Type': 'application/json',
    });
    expect(sent[0]!.init.headers).not.toHaveProperty('Authorization');
  });

  it('reads the stream: text, thinking, stop, usage and a list-price cost', async () => {
    const tokens: string[] = [];
    const { fetch } = recorder(() =>
      sse([
        {
          type: 'message_start',
          message: {
            id: 'msg_1',
            model: 'claude-sonnet-5-5',
            usage: {
              input_tokens: 100,
              cache_read_input_tokens: 1000,
              cache_creation_input_tokens: 0,
              output_tokens: 1,
            },
          },
        },
        { type: 'content_block_start', index: 0, content_block: { type: 'thinking' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'h' } },
        { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Elder ' } },
        { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Mo nods.' } },
        { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 50 } },
        { type: 'message_stop' },
      ]),
    );
    const r = await anthropicChat(
      { messages: [USER] },
      { apiKey: 'k', fetch, onToken: (t) => tokens.push(t) },
    );
    expect(r.text).toBe('Elder Mo nods.');
    expect(tokens).toEqual(['Elder ', 'Mo nods.']);
    expect(r.reasoning).toBe('h');
    expect(r.finishReason).toBe('end_turn');
    expect(r.provider).toBe('Anthropic');
    expect(r.id).toBe('msg_1');
    expect(r.usage).toMatchObject({ promptTokens: 1100, cachedTokens: 1000, completionTokens: 50 });
    // 100 fresh at $2, 1000 cached at $0.10, 50 out at $10, per million.
    expect(r.usage.cost).toBeCloseTo((100 * 2 + 1000 * 0.1 + 50 * 10) / 1e6, 10);
  });

  it('throws an error event as an AnthropicError', async () => {
    const { fetch } = recorder(() =>
      sse([{ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }]),
    );
    await expect(anthropicChat({ messages: [USER] }, { apiKey: 'k', fetch })).rejects.toThrow(
      AnthropicError,
    );
  });

  it('retries once on overloaded (529) before any text', async () => {
    let n = 0;
    const { sent, fetch } = recorder(() =>
      n++ === 0
        ? new Response('overloaded', { status: 529 })
        : sse([{ type: 'content_block_delta', delta: { type: 'text_delta', text: 'ok' } }]),
    );
    const r = await anthropicChat({ messages: [USER] }, { apiKey: 'k', fetch, retryWaitMs: 0 });
    expect(sent).toHaveLength(2);
    expect(r.text).toBe('ok');
  });
});

describe('OpenAI requests', () => {
  it('shapes a Chat Completions body for a reasoning model', () => {
    const body = buildOpenAiBody({ ...ROLE_SETTINGS.fight, messages: [SYSTEM, USER] });
    expect(body).toMatchObject({
      model: 'gpt-6.2-sol',
      stream: true,
      stream_options: { include_usage: true },
      reasoning_effort: 'low',
      messages: [
        { role: 'developer', content: 'The fixed text.' },
        { role: 'user', content: 'I bow to the elder.' },
      ],
    });
    expect(body.max_completion_tokens).toBeGreaterThan(400);
    expect(body).not.toHaveProperty('max_tokens');
    expect(body).not.toHaveProperty('temperature');
    expect(body).not.toHaveProperty('provider');
  });

  it('reasons more for the narrator and passes JSON Schema through as is', () => {
    expect(buildOpenAiBody({ ...ROLE_SETTINGS.narrator, messages: [USER] }).reasoning_effort).toBe(
      'medium',
    );
    expect(buildOpenAiBody({ messages: [USER], response_format: FORMAT }).response_format).toEqual(
      FORMAT,
    );
  });

  it('sends a Bearer key and prices the stream from the list', async () => {
    const { sent, fetch } = recorder(() => sseResponse('The gate opens.', { cost: 0 }));
    const r = await openAiChat({ messages: [USER] }, { apiKey: 'sk-test', fetch });
    expect(sent[0]!.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(sent[0]!.init.headers).toMatchObject({ Authorization: 'Bearer sk-test' });
    expect(sent[0]!.init.headers).not.toHaveProperty('X-Title');
    expect(r.text).toBe('The gate opens.');
    expect(r.provider).toBe('OpenAI');
    // The mock stream's usage: 100 prompt (40 cached), 20 out, on GPT-6.2 Sol.
    expect(r.usage.cost).toBeCloseTo((60 * 2 + 40 * 0.2 + 20 * 10) / 1e6, 10);
  });
});

describe('priceCall', () => {
  it('is 0 for a model the list does not know, and for OpenRouter', () => {
    const u = { promptTokens: 10, cachedTokens: 0, cacheWriteTokens: 0, completionTokens: 10 };
    expect(priceCall('anthropic', 'claude-somebody-9', u)).toBe(0);
    expect(priceCall('openrouter', 'z-ai/glm-5.2', u)).toBe(0);
  });

  it('bills cache writes at their own price', () => {
    const u = { promptTokens: 1000, cachedTokens: 0, cacheWriteTokens: 1000, completionTokens: 0 };
    expect(priceCall('anthropic', 'claude-sonnet-5-5', u)).toBeCloseTo((1000 * 2.5) / 1e6, 10);
  });
});

describe('keys', () => {
  it('reads one env var per provider', () => {
    const keys = envKey({
      OPENROUTER_API_KEY: ' or ',
      ANTHROPIC_API_KEY: 'ant',
      OPENAI_API_KEY: '',
    });
    expect(keys.key()).toBe('or');
    expect(keys.key('anthropic')).toBe('ant');
    expect(keys.key('openai')).toBeNull();
  });

  it('calls the chosen provider on its own key and model', async () => {
    const { sent, fetch } = recorder(() => sse([{ type: 'message_stop' }]));
    const keys = typedKey((p) => ({ openrouter: 'or', anthropic: 'ant', openai: '' })[p]);
    const ai = keyedProvider(keys, { fetch }, () => ({
      provider: 'anthropic',
      model: 'claude-opus-5-5',
    }));
    await ai.chat({ messages: [USER] });
    expect(sent[0]!.url).toContain('api.anthropic.com');
    expect(sent[0]!.init.headers).toMatchObject({ 'x-api-key': 'ant' });
    expect(JSON.parse(sent[0]!.init.body as string).model).toBe('claude-opus-5-5');
  });

  it('stays on OpenRouter and GLM with no choice, as before', async () => {
    const { sent, fetch } = recorder(() => sseResponse('hi'));
    await keyedProvider(
      typedKey(() => 'or'),
      { fetch },
    ).chat({ messages: [USER] });
    expect(sent[0]!.url).toContain('openrouter.ai');
    expect(JSON.parse(sent[0]!.init.body as string).model).toBe('z-ai/glm-5.2');
  });

  it('throws NoKeyError naming the provider that has no key', async () => {
    const ai = keyedProvider(
      typedKey((p) => (p === 'openrouter' ? 'or' : '')),
      {},
      () => ({ provider: 'openai' }),
    );
    const err = await ai.chat({ messages: [USER] }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NoKeyError);
    expect((err as NoKeyError).provider).toBe('openai');
    expect((err as Error).message).toContain('OpenAI');
  });
});
