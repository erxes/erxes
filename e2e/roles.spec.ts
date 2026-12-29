import { coreClient, expect, expectAccessible, test, unique } from './fixtures';

test('a new role keeps its permission, and discarding an edit restores it', async ({
  page,
  api,
}) => {
  const name = 'Sales ' + unique();

  await page.goto('/settings/roles');
  await page.getByRole('button', { name: 'New role' }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  const use = page.getByRole('checkbox', { name: 'Can do — See customers and companies' });

  await use.click();
  await expect(use).toBeChecked();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await expect(use).toBeChecked();
  await use.click();
  await page.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(use).toBeChecked();

  const role = (await api.roles.list({})).data.find((item) => item.name === name);

  expect(role?.permissions).toEqual(['contacts.view']);

  if (role) await api.roles.remove({ key: role.key });
});

test('an inviter only sees roles that do no more than their own', async ({
  api,
  browser,
  baseURL,
}) => {
  const grant = 'contacts.view';
  const email = 'lead-' + unique() + '@example.test';
  const password = 'Test-pass-' + unique() + '-1';

  const lead = await api.roles.create({
    name: 'Lead ' + unique(),
    permissions: ['team.view', 'team.invite', 'assistant.chat', 'assistant.manage', grant],
  });

  const reader = await api.roles.create({ name: 'Reader ' + unique(), permissions: [grant] });

  const editor = await api.roles.create({
    name: 'Editor ' + unique(),
    permissions: [grant, 'contacts.edit'],
  });

  await api.users.invite({ email, password, role: lead.key });

  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  const manager = coreClient(page.request, baseURL);

  try {
    await manager.auth.signIn({ email, password });
    await manager.auth.onboarded();
    await page.goto('/settings/team-members');
    await page.getByRole('button', { name: 'Invite team members' }).click();
    const dialog = page.getByRole('dialog', { name: 'Invite team members' });

    await expectAccessible(page);
    await dialog.getByRole('combobox').click();
    await expect(page.getByRole('option', { name: reader.name })).toBeVisible();
    await expect(page.getByRole('option', { name: editor.name })).toHaveCount(0);
    await expect(page.getByRole('option', { name: 'Admin' })).toHaveCount(0);
    await expect(page.getByRole('option', { name: 'Member', exact: true })).toHaveCount(0);

    await page.goto('/ai-team/new');
    await page.getByRole('combobox', { name: 'Role' }).click();
    await expect(page.getByRole('option', { name: reader.name })).toBeVisible();
    await expect(page.getByRole('option', { name: editor.name })).toHaveCount(0);
    await expect(page.getByRole('option', { name: 'Admin' })).toHaveCount(0);
  } finally {
    await api.roles.remove({ key: reader.key });
    await api.roles.remove({ key: editor.key });
  }
});

test('a team employee gets a role at hiring and uses the team role picker afterwards', async ({
  api,
  page,
}) => {
  const reader = await api.roles.create({
    name: 'Reporter ' + unique(),
    permissions: ['contacts.view'],
  });

  await page.goto('/ai-team/new');
  await page.getByRole('textbox', { name: 'Name' }).fill('Daily reporter');
  await page.getByRole('combobox', { name: 'Role' }).click();
  await page.getByRole('option', { name: reader.name }).click();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Hire', exact: true }).click();
  await expect(page).toHaveURL(/\/ai-team\/(?!new$)[\w-]+$/);
  const id = new URL(page.url()).pathname.split('/').at(-1);

  if (!id) throw new Error('Missing employee id');

  const role = page.getByRole('main').getByRole('button', { name: reader.name, exact: true });
  await expect(role).toBeHidden();
  await expect(page.getByRole('tab', { name: 'Chat', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await expect(role).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Job', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: /access/i })).toHaveCount(0);
  await expectAccessible(page);
  await page.getByRole('tab', { name: 'About', exact: true }).click();
  await role.click();
  await page.getByRole('option', { name: 'Member', exact: true }).click();
  await expect(role).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole('main').getByRole('button', { name: 'Member', exact: true }),
  ).toBeVisible();
  const employee = await api.agents.get({ id });

  if (!employee?.userId) throw new Error('Missing employee');
  expect(employee.keyId).toBeNull();
  expect((await api.users.get({ id: employee.userId })).role).toBe('member');
  await api.agents.remove({ id: employee.id });
  await api.roles.remove({ key: reader.key });
});
