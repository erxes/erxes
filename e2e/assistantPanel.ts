import type { Locator, Page } from '@playwright/test';
import { MODEL_KEY } from './assistantModel';
import { type coreClient, expect } from './fixtures';

const FAKE_MODEL_HINT =
  'Start the stack with ASSISTANT_KIMI_URL=http://127.0.0.1:3510/v1 so the API talks to the fake model';

const kimiConnected = async (api: ReturnType<typeof coreClient>) =>
  (await api.assistant.providers()).data.some((entry) => entry.provider === 'kimi');

export const connectFakeModel = async ({ api }: { api: ReturnType<typeof coreClient> }) => {
  if (!(await kimiConnected(api))) {
    const connected = await api.integrations
      .connect({ key: 'kimi', name: 'Kimi', keys: { apiKey: MODEL_KEY } })
      .then(
        () => true,
        () => kimiConnected(api),
      );

    expect(connected, FAKE_MODEL_HINT).toBe(true);
  }

  const { data } = await api.assistant.models();

  expect(
    data.find((entry) => entry.provider === 'kimi')?.error ?? null,
    FAKE_MODEL_HINT,
  ).toBeNull();
};

export const openAssistant = async (page: Page, path = '/') => {
  await page.goto(path);
  await page.getByRole('button', { name: 'Assistant', exact: true }).click();

  return page.getByRole('complementary', { name: 'Assistant' });
};

/** The assistant page's chats, in the menu its header opens. */
export const openChats = async (page: Page) => {
  await page.getByRole('main').getByRole('button', { name: 'Conversations' }).click();

  return page.getByRole('navigation', { name: 'Conversations' });
};

export const ask = async (panel: Locator, text: string) => {
  await panel.getByRole('textbox', { name: 'Message' }).fill(text);
  await panel.getByRole('textbox', { name: 'Message' }).press('Enter');
};
