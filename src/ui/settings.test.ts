import { describe, expect, it } from 'vitest';
import {
  cleanSettings,
  DEFAULT_SETTINGS,
  hasAiKey,
  migrateSettings,
  SETTINGS_VERSION,
} from './settings.ts';

describe('settings', () => {
  it('keeps good values and drops bad ones back to the defaults', () => {
    const s = cleanSettings({
      activeSlot: 2,
      textScale: 9,
      motion: 'sideways',
      accent: '#123456',
      crack: 'not a color',
      rarity: { gold: '#ffaa00', mauve: '#ffffff', red: 4 },
      web: 2.6,
      weather: -1,
    });
    expect(s.activeSlot).toBe(2);
    expect(s.textScale).toBe(1.5);
    expect(s.motion).toBe('system');
    expect(s.accent).toBe('#123456');
    expect(s.crack).toBe(DEFAULT_SETTINGS.crack);
    expect(s.rarity).toEqual({ gold: '#ffaa00' });
    expect(s.web).toBe(3);
    expect(s.weather).toBe(0);
    expect(s.rim).toBe(1);
  });

  it("keeps the sound's volumes to 0 to 100 and mute-when-unfocused on unless turned off", () => {
    const s = cleanSettings({ master: 140, music: -5, ambience: 33.4, effects: 'loud' });
    expect([s.master, s.music, s.ambience, s.effects]).toEqual([100, 0, 33, 80]);
    expect(s.muteUnfocused).toBe(true);
    expect(cleanSettings({ muteUnfocused: false }).muteUnfocused).toBe(false);
  });

  it('an empty store is the defaults', () => {
    expect(cleanSettings({})).toEqual(DEFAULT_SETTINGS);
  });

  describe('the AI choice (version 2)', () => {
    it('brings an unversioned store with an OpenRouter key up to version 2, unchanged in use', () => {
      const old = {
        textScale: 1.15,
        openRouterKey: ' sk-or-old ',
        aiMeter: { calls: 3, cost: 0.5 },
      };
      const s = cleanSettings(old);
      expect(s.version).toBe(SETTINGS_VERSION);
      expect(s.aiKeys).toEqual({ openrouter: 'sk-or-old', anthropic: '', openai: '' });
      expect(s.aiProvider).toBe('openrouter');
      expect(s.aiModels).toEqual({ openrouter: '', anthropic: '', openai: '' });
      expect(s.textScale).toBe(1.15);
      expect(s.aiMeter.calls).toBe(3);
      expect(hasAiKey(s)).toBe(true);
      expect(s).not.toHaveProperty('openRouterKey');
    });

    it('migrates once and leaves a current store alone', () => {
      const current = {
        version: 2,
        aiKeys: { openrouter: '', anthropic: 'sk-ant', openai: '' },
        aiProvider: 'anthropic',
        aiModels: { anthropic: 'claude-opus-5-5' },
        // A leftover old field doesn't overwrite the keys.
        openRouterKey: 'stale',
      };
      expect(migrateSettings(current).aiKeys).toEqual(current.aiKeys);
      const s = cleanSettings(current);
      expect(s.aiProvider).toBe('anthropic');
      expect(s.aiModels.anthropic).toBe('claude-opus-5-5');
      expect(s.aiKeys.openrouter).toBe('');
      expect(cleanSettings(s)).toEqual(s);
    });

    it('drops an unknown provider back to OpenRouter and non-string keys to empty', () => {
      const s = cleanSettings({
        version: 2,
        aiProvider: 'gemini',
        aiKeys: { openrouter: 7, anthropic: ' a ' },
      });
      expect(s.aiProvider).toBe('openrouter');
      expect(s.aiKeys).toEqual({ openrouter: '', anthropic: 'a', openai: '' });
      expect(hasAiKey(s)).toBe(false);
    });
  });
});
