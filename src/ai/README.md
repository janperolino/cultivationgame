# src/ai

The GLM layer (design § How GLM fits in; § The resolver, What GLM sees). Nothing here changes game state; the engine applies everything. `src/core` never imports it.

- `openrouter.ts`: streaming chat completions over fetch and server-sent events, for Node and the browser, and the seam every provider shares: `ChatRequest` in, `ChatResult` out, and `postStream` (the timeout, the stall and the one retry). Thinking is off by default, every call asks for `usage.include`, and `CostMeter` adds up the cost by role.
- `anthropic.ts` and `openai.ts`: the same `ChatProvider` over Anthropic's Messages API (with `anthropic-dangerous-direct-browser-access`, API version 2026-10-21) and OpenAI's Chat Completions, straight from the browser on the player's key. Each turns the role's settings into what that API takes: no temperature (the current models refuse it), the reply's JSON as structured output, "thinking off" as Sonnet 5.5's `between_tools` or a low effort, with room on top of `max_tokens` where thinking can't be turned off. Neither reports a cost, so the call is priced from the list.
- `providers.ts`: the three providers, their `.env.local` names, a short curated list of models with the default first (GLM 5.2, Claude Sonnet 5.5, GPT-6.2 Sol), and list prices.
- `keys.ts`: where the keys come from (`KeySource`), one per provider: `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` in `.env.local` for the Node scripts, the keys typed in Settings for the browser (`ui/ai.ts`); M8's sign-in is another source. Never a `VITE_` env. `keyedProvider` calls the provider and model chosen in Settings, read fresh on every call; with no choice it is OpenRouter on GLM, as the Node scripts still are.
- `call.ts`: each role's settings and hosts, every call on the meter, and `callJson`: a reply checked with Zod, retried once with the error, then failed so the role falls back.
- `context.ts`: the context builder. The fixed text first so it caches, then the region, your sheet, the scene, the recent turns and the task, holding only what your character knows. Strangers go in under the scene's own refs (`stranger-1`), and people as behaviour (`content/behaviour.ts`).
- `interpret.ts`: your words as the resolver's plans, one reading or two or three; a fight's turn as a main and a minor action.
- `outcome.ts`: the engine's outcome as the narrator gets it, named as the context names people.
- `narrate.ts`: the narrator (streamed prose, the tail, the tail alone as a retry, the scene's clicks as a fallback) and the chronicler.
- `prompts.ts`: the fixed text (rules, world bible, voice, the acts) and each role's job.
- `schemas.ts`: what each role returns, as Zod and as JSON Schema for strict structured output.
- `mock.ts`: `mockProvider` replays canned replies (it stands in for any provider) for tests and UI work; `sseResponse` fakes a raw OpenRouter stream.
- `playbook.ts`: the playbook's sentences in one scene, for the tests and `npm run glm`.
- `scene.ts` (P3.9): a scene you went into as GLM gets it: the view of the saved scene with its last turns, notes and summary, the words each moment is told in, where you stand under a card's opening line, and the tone setting (mature or not, no refusal lines). The go-in screen's store (`ui/goin.ts`) runs a turn through it.

`npm run spike` (`sim/spike.ts`) was P0.3's measurement (`docs/spike-report.md`); `npm run glm` (`sim/glm.ts`) runs P3.8's roles on GLM by hand and writes `docs/spike/p3.8-roles.md`; `npm run goin` (`sim/goin.ts`) plays P3.9's road scenes through the whole pipeline on GLM and writes `docs/spike/p3.9-road.md`.
