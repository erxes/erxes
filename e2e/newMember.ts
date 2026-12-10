import type { Browser } from '@playwright/test';
import { type coreClient, unique } from './fixtures';

type Api = ReturnType<typeof coreClient>;

const PASSWORD = `Mm-${unique()}${unique()}-1`;

const invite = async (api: Api, fullName: string, role = 'member') => {
  const email = `member-${unique()}@e2e.test`;
  const { id } = await api.users.invite({ email, password: PASSWORD, fullName, role });

  return { id, email };
};

const signIn = async (browser: Browser, email: string) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();

  await page.goto('/');
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();

  return page;
};

export const signInAsNewMember = async (browser: Browser, api: Api, role?: string) => {
  const { email } = await invite(api, 'Mia Member', role);

  return signIn(browser, email);
};

export const signInAsNewOwner = async (browser: Browser, api: Api) => {
  const { id, email } = await invite(api, 'Nora Owner');

  await api.users.update({ id, role: 'owner' });

  return signIn(browser, email);
};
