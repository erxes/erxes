import { AxeBuilder } from '@axe-core/playwright';
import { CORE_API_PREFIX, coreContract } from '@erxes/core-contract';
import { createORPCClient } from '@orpc/client';
import type { ContractRouterClient } from '@orpc/contract';
import { OpenAPILink } from '@orpc/openapi-client/fetch';
import {
  test as base,
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

export const OWNER_STATE = resolve(import.meta.dirname, 'test-results/.auth/owner.json');

/** A suffix that keeps records from parallel tests (and reruns) apart. */
export const unique = () => randomBytes(3).toString('hex');

/**
 * The typed contract client over Playwright's request context, so seeding shares the
 * page's session cookie. Writes carry the header browsers send, which core's CSRF check reads.
 */
export const coreClient = (request: APIRequestContext, baseURL: string | undefined) => {
  const client: ContractRouterClient<typeof coreContract> = createORPCClient(
    new OpenAPILink(coreContract, {
      url: `${baseURL ?? ''}${CORE_API_PREFIX}`,
      fetch: async (call) => {
        const response = await request.fetch(call.url, {
          method: call.method,
          headers: { ...Object.fromEntries(call.headers), 'sec-fetch-site': 'same-origin' },
          data: call.body ? Buffer.from(await call.arrayBuffer()) : undefined,
        });

        // A 204 must have no body at all, not an empty one.
        const body = await response.text();

        return new Response(body || null, {
          status: response.status(),
          headers: response.headers(),
        });
      },
    }),
  );

  return client;
};

/**
 * Fails on serious or critical axe violations on the page as it is now, listing
 * each rule with the elements that break it.
 */
export const expectAccessible = async (page: Page) => {
  // Colours are checked at rest, not halfway through a fade or slide. Spinners and
  // pulses loop forever, so only animations that end are waited for.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== 'running' ||
          animation.effect?.getTiming().iterations === Infinity,
      ),
  );

  const { violations } = await new AxeBuilder({ page }).analyze();

  const blocking = violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map(
      (violation) =>
        `${violation.id} (${violation.impact}): ${violation.help}\n${violation.nodes
          .map(
            (node) =>
              `  ${node.target.join(' ')}\n    ${node.html.slice(0, 200)}\n    ${node.failureSummary ?? ''}`,
          )
          .join('\n')}`,
    );

  expect(blocking, `axe on ${page.url()}`).toEqual([]);
};

/** `expectAccessible` in the light theme, then the dark one, for specs that run in one project. */
export const expectAccessibleInBothThemes = async (page: Page) => {
  // The app follows the scheme in an effect: check once <html> shows the theme.
  const showTheme = async (theme: 'light' | 'dark') => {
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`, 'u'));
  };

  await showTheme('light');
  await expectAccessible(page);
  await showTheme('dark');
  await expectAccessible(page);
  await showTheme('light');
};

/** Opens every section's empty fields, which wait behind "Show N empty fields". */
export const showEmptyFields = async (scope: Page | Locator) => {
  const folded = scope.getByRole('button', { name: /^Show \d+ empty fields?$/u });

  await expect(folded.first()).toBeVisible();

  while ((await folded.count()) > 0) await folded.first().click();
};

export const test = base.extend<{ api: ReturnType<typeof coreClient>; closesContexts: void }>({
  // Playwright closes the test's own context only: another member's page would stay open and
  // keep drawing and polling through every later test of the worker.
  closesContexts: [
    async ({ browser }, use) => {
      await use();
      await Promise.all(browser.contexts().map((context) => context.close()));
    },
    { auto: true },
  ],
  api: async ({ page, baseURL }, use) => {
    await use(coreClient(page.request, baseURL));
  },
});

export { expect };
