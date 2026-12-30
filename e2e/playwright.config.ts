import { defineConfig, devices } from '@playwright/test';
import { VAULT_PORT } from './appVault';
import { MODEL_PORT } from './assistantModel';
import { OWNER_STATE } from './fixtures';

// The stack under test: CI's deploy/docker-compose.yml on :8080, or `pnpm dev` on :3500.
const { CI, E2E_BASE_URL } = process.env;

/**
 * Specs that change a setting every run shares (eBarimt, who owns the organisation, the apps
 * it connects) run in the light project only and check the dark theme themselves
 * (`expectAccessibleInBothThemes`): two runs at once would undo each other's settings.
 */
const ORG_WIDE = ['ebarimt.spec.ts', 'onboarding.spec.ts', 'organizationApps.spec.ts'];

/**
 * Daily flows in Chromium against a running stack on a fresh database. The setup
 * project creates the organisation through the API; every spec reuses its owner session.
 * Each flow runs in the light and the dark theme, so axe checks contrast in both.
 */
export default defineConfig({
  testDir: '.',
  outputDir: 'test-results',
  webServer: [
    { server: 'modelServer.ts', port: MODEL_PORT },
    { server: 'vaultServer.ts', port: VAULT_PORT },
  ].map(({ server, port }) => ({
    command: `pnpm exec tsx ${server}`,
    port,
    reuseExistingServer: !CI,
  })),
  fullyParallel: true,
  forbidOnly: Boolean(CI),
  workers: CI ? 4 : 2,
  // Passing flows take up to 30 seconds on CI's runners, four at a time.
  timeout: CI ? 60_000 : 30_000,
  // There a page needs up to 6 seconds to draw after a full load.
  expect: { timeout: CI ? 15_000 : 5_000 },
  reporter: CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: E2E_BASE_URL ?? 'http://localhost:3500',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: 'owner.setup.ts' },
    ...(['light', 'dark'] as const).map((colorScheme) => ({
      name: colorScheme,
      dependencies: ['setup'],
      ...(colorScheme === 'dark' && { testIgnore: ORG_WIDE }),
      use: { ...devices['Desktop Chrome'], colorScheme, storageState: OWNER_STATE },
    })),
  ],
});
