import type { Page } from '@playwright/test';
import { type coreClient, expect, expectAccessible, test, unique } from './fixtures';

/**
 * Settings › Loyalty programmes › Add programme: points expire after 12 months, and tiers
 * follow the points earned (Silver from 0, Gold from 100). Answers the programme's page.
 */
const addProgramme = async (page: Page, name: string) => {
  await page.goto('/settings/loyalty-programs');
  await expectAccessible(page);
  // The header's (an empty list repeats it).
  await page.getByRole('button', { name: 'Add programme' }).first().click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByLabel('One point is worth').fill('10');
  await page.getByLabel('Points expire after').fill('12');
  await page.getByRole('button', { name: 'Add tier' }).click();
  await page.getByRole('button', { name: 'Add tier' }).click();
  await page.getByRole('textbox', { name: 'Tier' }).first().fill('Silver');
  await page.getByLabel('From').first().fill('0');
  await page.getByRole('textbox', { name: 'Tier' }).last().fill('Gold');
  await page.getByLabel('From').last().fill('100');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Add programme' }).click();
  await page.waitForURL(/\/settings\/loyalty-programs\/(?!new$)\w+$/);

  return page.url();
};

/**
 * A manual automation whose step gives 150 points in the programme its picker offers, turned
 * on in the builder and run on the customer.
 */
const givePoints = async (
  page: Page,
  api: ReturnType<typeof coreClient>,
  {
    programme,
    automation,
    customerId,
  }: { programme: string; automation: string; customerId: string },
) => {
  const { id } = await api.automations.create({
    name: automation,
    definition: {
      trigger: { kind: 'manual', audience: { type: 'customer' } },
      steps: [
        { id: 'give', type: 'action', action: 'core.loyalty.give_points', input: { points: 150 } },
      ],
    },
  });

  await page.goto(`/automations/${id}`);
  await page.getByRole('button', { name: /^Do this Give loyalty points/i }).click();
  await page.getByRole('combobox', { name: 'Programme' }).click();
  await page.getByRole('option', { name: programme }).click();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await expect(page.getByText(`Programme: ${programme} · Points: 150`)).toBeVisible();
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByText('Live', { exact: true })).toBeVisible();

  await api.automations.start({ id, subjects: [customerId] });
  await expect
    .poll(
      async () => {
        const { data } = await api.automations.runs({ id });

        return data.find((run) => run.subjectId === customerId)?.status;
      },
      { timeout: 20_000 },
    )
    .toBe('succeeded');
};

test('a member sets up a loyalty programme, an automation gives points and the Points tab shows them', async ({
  page,
  api,
}) => {
  // A long flow (programme, automation run, Points tab, archive) with axe at each step: 27-34 s
  // on CI, over the default 30 s.
  test.setTimeout(60_000);

  const suffix = unique();
  const name = `Club ${suffix}`;
  const automation = `Welcome points ${suffix}`;
  const customer = await api.customers.create({ firstName: `Grace ${suffix}` });
  const programPage = await addProgramme(page, name);

  await givePoints(page, api, { programme: name, automation, customerId: customer.id });

  // Points, opened from Related: the balance, the tier its earnings reach, what expires next, the
  // history.
  await page.goto(`/contacts/customers/${customer.id}`);
  await page.getByRole('button', { name: 'Points', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Points', selected: true })).toBeVisible();

  const programme = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name, exact: true }) });

  const balance = programme.getByText(/^150 points · worth /);

  await expect(balance).toBeVisible();
  await expect(programme.getByText('Gold', { exact: true })).toBeVisible();
  await expect(programme.getByText(/^150 points on /)).toBeVisible();

  const earned = page.getByRole('listitem').filter({ hasText: automation });

  await expect(earned).toContainText('Earned');
  await expect(earned).toContainText('+150');
  await expectAccessible(page);

  // Taking more than the balance is refused, and the balance stays.
  await programme.getByRole('button', { name: 'Adjust points' }).click();

  const sheet = page.getByRole('dialog', { name: `Adjust points in ${name}` });

  await sheet.getByRole('button', { name: 'Take' }).click();
  await sheet.getByLabel('Points').fill('500');
  await sheet.getByLabel('Reason').fill('Counted twice');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(
    sheet.getByText('Only 150 points can be taken: taking never goes below zero.'),
  ).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(balance).toBeVisible();

  // Archived, the programme is read only.
  await page.goto(programPage);
  await page.getByRole('button', { name: 'Archive' }).click();
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText(/^Archived on /)).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Name' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Archive' })).toHaveCount(0);
  await expectAccessible(page);
});
