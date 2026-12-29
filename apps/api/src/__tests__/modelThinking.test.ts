import { afterEach, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { customProviders } from '~/envFields';
import { modelThinking } from '~/modules/assistant/modelThinking';

describe('modelThinking', () => {
  afterEach(() => {
    Object.assign(config.assistant, { customProviders: [] });
  });

  it('returns none for gateway or custom models absent from models.dev and pi-ai', () => {
    expect(modelThinking('erxes', 'erxes-ai')).toEqual({ kind: 'none', levels: [] });
    expect(modelThinking('erxes', 'custom-unlisted-model')).toEqual({ kind: 'none', levels: [] });
  });

  it('returns none for custom openai-completions providers even for unknown or reasoning models', () => {
    Object.assign(config.assistant, {
      customProviders: customProviders.parse(
        JSON.stringify([
          {
            id: 'gateway',
            name: 'Gateway',
            baseUrl: 'http://gateway.test/v1',
            api: 'openai-completions',
            models: ['custom-model', 'gpt-6-luna'],
          },
        ]),
      ),
    });

    expect(modelThinking('gateway', 'custom-model')).toEqual({ kind: 'none', levels: [] });
    expect(modelThinking('gateway', 'gpt-6-luna')).toEqual({ kind: 'none', levels: [] });
  });

  it('falls back to pi-ai known reasoning levels when a model is absent from models.dev', () => {
    expect(modelThinking('openai', 'gpt-6.1-terra')).toEqual({
      kind: 'effort',
      levels: ['off', 'low', 'medium', 'high', 'xhigh', 'max'],
    });
    expect(modelThinking('openai', 'gpt-5.6-cyber')).toEqual({
      kind: 'effort',
      levels: ['low', 'medium', 'high', 'xhigh', 'max'],
    });
  });

  it('reads thinking levels from models.dev when present', () => {
    expect(modelThinking('openai', 'gpt-6-luna')).toEqual({
      kind: 'effort',
      levels: ['off', 'low', 'medium', 'high', 'xhigh', 'max'],
    });
  });
});
