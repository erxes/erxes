import { act } from 'react';
import { expect, vi } from 'vite-plus/test';

export const TWO_PROVIDERS = [
  {
    provider: 'openai',
    label: 'OpenAI',
    error: null,
    models: [{ id: 'gpt-5', family: 'gpt', name: 'GPT-5', recommended: true, thinking: null }],
  },
  {
    provider: 'anthropic',
    label: 'Anthropic',
    error: null,
    models: [
      {
        id: 'claude-sonnet-4',
        family: 'claude',
        name: 'Claude Sonnet 4',
        recommended: true,
        thinking: null,
      },
    ],
  },
];

export const providerReplies = {
  '/core/v1/assistant/providers': () => ({
    data: [
      { provider: 'openai', label: 'OpenAI' },
      { provider: 'anthropic', label: 'Anthropic' },
    ],
    locked: false,
  }),
};

export const pickOption = async (label: string) => {
  const option = await vi.waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((item) =>
      item.textContent?.includes(label),
    );

    expect(found).toBeDefined();

    return found;
  });

  await act(async () => {
    option?.click();
  });
};

export const modelTrigger = () =>
  document.querySelector<HTMLButtonElement>('button[aria-label^="Model:"]');

export const openModelPicker = () =>
  act(async () => {
    modelTrigger()?.click();
  });
