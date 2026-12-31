import { describe, expect, it } from 'vite-plus/test';
import { formatModelLabel, offeredHere, providerName } from '~/modules/assistant/providers';

const OWN_KEY = ['openai', 'anthropic', 'openrouter', 'trustedrouter', 'kimi', 'kimi-code', 'grok'];

describe('the AI providers each deployment offers', () => {
  it('offers erxes AI on SaaS and self-hosted, and own-key providers only self-hosted', () => {
    expect(offeredHere('erxes', true)).toBe(true);
    expect(offeredHere('erxes', false)).toBe(true);
    expect(OWN_KEY.filter((provider) => offeredHere(provider, true))).toEqual([]);
    expect(OWN_KEY.filter((provider) => offeredHere(provider, false))).toEqual(OWN_KEY);
    expect(offeredHere('acme-gateway', true)).toBe(true);
  });

  it('names erxes AI the same everywhere', () => {
    expect(providerName('erxes')).toBe('erxes AI');
    expect(formatModelLabel('erxes AI', 'erxes AI')).toBe('erxes AI');
    expect(formatModelLabel('Erxes AI', 'erxes AI')).toBe('erxes AI');
    expect(formatModelLabel('erxes AI', 'gemini-4-neon-high')).toBe(
      'erxes AI · gemini-4-neon-high',
    );
  });
});
