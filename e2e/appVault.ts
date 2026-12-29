import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { z } from 'zod';
import { VAULT_KEY } from '../apps/api/src/__tests__/fakeOneVault';
import { coreClient, expect, expectAccessible } from './fixtures';
import { signInAsNewMember } from './newMember';

export const VAULT_PORT = Number(process.env.E2E_VAULT_PORT ?? 3520);

export const CONNECTORS = '/settings/assistant-connectors';

export const INTEGRATIONS = '/settings/integrations';

const HINT = `Start the stack with ONE_API_URL=http://127.0.0.1:${VAULT_PORT} ONE_API_KEY=${VAULT_KEY} so the API talks to the fake app service`;

const Held = z.object({
  rows: z.array(z.object({ id: z.string(), identity: z.string(), platform: z.string() })),
});

/** Opens the connectors as a new member, so tests running at once don't share their apps. */
export const openAsNewMember = async (
  browser: Browser,
  api: ReturnType<typeof coreClient>,
  baseURL: string | undefined,
) => {
  const page = await signInAsNewMember(browser, api);

  await expect(page.getByRole('heading', { name: 'Choose your language' })).toBeVisible();

  const member = coreClient(page.request, baseURL);

  await member.auth.onboarded();
  await page.goto(CONNECTORS);

  expect((await member.assistant.mcpServers({})).appsEnabled, HINT).toBe(true);

  return { page, member, yours: page.getByRole('region', { name: 'Yours' }) };
};

/** Signs a member's or an organisation's app out at the app service, as its provider can anytime. */
export const signOutApp = async (
  request: APIRequestContext,
  holderId: string,
  platform: string,
) => {
  const vault = `http://127.0.0.1:${VAULT_PORT}/v1/vault/connections`;
  const headers = { 'x-one-secret': VAULT_KEY };
  const { rows } = Held.parse(await (await request.get(vault, { headers })).json());

  // `<organisation>:<member>`, or the organisation alone.
  const held = rows.filter((row) => row.platform === platform && row.identity.endsWith(holderId));

  await Promise.all(held.map(({ id }) => request.delete(`${vault}/${id}`, { headers })));
  expect(held).not.toHaveLength(0);
};

/** Members never learn which service connects their apps. */
export const expectNoVendor = async (page: Page) =>
  expect(await page.locator('body').ariaSnapshot()).not.toMatch(/\bOne\b|withone/iu);

/** Does what opens an app's sign-in, answers it, and waits for its window to be gone. */
export const allow = async (page: Page, app: string, opens: () => Promise<void>) => {
  const [popup] = await Promise.all([page.waitForEvent('popup'), opens()]);

  await expect(popup.getByRole('heading', { name: `Sign in to ${app}` })).toBeVisible();
  await expectNoVendor(page);
  await expectAccessible(page);

  const closed = popup.waitForEvent('close');

  await popup.getByRole('link', { name: 'Allow' }).click();
  await closed;
  await expect(page.getByRole('dialog', { name: `Connecting ${app}…` })).toHaveCount(0);
};

export const signIn = async (page: Page, app: string, opens: () => Promise<void>) => {
  await allow(page, app, opens);
  await expect(page.getByText(`${app} is connected`)).toBeVisible();
};
