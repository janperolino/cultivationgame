// Going in's AI for the app (src/ai): the provider and model chosen in Settings, on the key typed
// there for that provider, all read fresh on every call, and one cost meter that keeps its totals
// in the settings. M8's sign-in swaps the key source here and nowhere else. P3.9's scenes call
// through `gameAi`.
import type { Ai } from '../ai/call.ts';
import { keyedProvider, typedKey } from '../ai/keys.ts';
import { CostMeter } from '../ai/openrouter.ts';
import { hasAiKey, saveSettings, useSettings } from './settings.ts';

export const keys = typedKey((p) => useSettings.getState().aiKeys[p]);

export const meter = new CostMeter(useSettings.getState().aiMeter);
meter.onChange = (aiMeter) => saveSettings({ aiMeter });

const choice = () => {
  const s = useSettings.getState();
  return { provider: s.aiProvider, model: s.aiModels[s.aiProvider] };
};

export const gameAi: Ai = {
  provider: keyedProvider(keys, { appTitle: 'Severed Heaven' }, choice),
  meter,
};

export function hasKey(): boolean {
  return hasAiKey(useSettings.getState());
}
