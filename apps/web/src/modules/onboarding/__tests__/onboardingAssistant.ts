import { act } from 'react';
import { expect, vi } from 'vite-plus/test';

export const loadAssistant = () => import('~/modules/assistant/AssistantPanel');

export const assistantPanel = () => {
  const panel = document.getElementById('assistant-panel');

  return panel && !panel.hidden ? panel : null;
};

export const panelText = () => {
  const panel = assistantPanel();

  expect(panel, 'the assistant panel is open').not.toBeNull();

  return panel?.textContent;
};

export const waitForGreeting = () =>
  vi.waitFor(() => expect(panelText()).toContain('Ask me anything'), { timeout: 3000 });

export const composerFocused = () => document.activeElement?.tagName === 'TEXTAREA';

export const newChat = () =>
  act(async () => {
    assistantPanel()?.querySelector<HTMLButtonElement>('button[aria-label="New chat"]')?.click();
  });

export const starters = () =>
  [...(assistantPanel()?.querySelectorAll('ul[aria-label="Suggestions"] button') ?? [])].map(
    (each) => each.textContent,
  );
