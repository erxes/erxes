import { defineConfig, devices } from '@playwright/test';
import { MODEL_PORT } from './assistantModel';
import { OWNER_STATE } from './fixtures';

// The stack under test: CI's deploy/docker-compose.yml on :8080, or `pnpm dev` on :3500.
const { CI, E2E_BASE_URL } = process.env;

/**
 * Specs that change a setting every run shares (eBarimt, the owner's onboarding answers) run in
 * the light project only and check the dark theme themselves (`expectAccessibleInBothThemes`):
 * two runs at once would undo each other's settings.
 */
const ORG_WIDE = ['ebarimt.spec.ts', 'onboarding.spec.ts'];

/**
 * Daily flows in Chromium against a running stack on a fresh database. The setup
 * project creates the organisation through the API; every spec reuses its owner session.
 * Each flow runs in the light and the dark theme, so axe checks contrast in both.
 */
export default defineConfig({
  testDir: '.',
  outputDir: 'test-results',
  webServer: {
    command: 'pnpm exec tsx modelServer.ts',
    port: MODEL_PORT,
    reuseExistingServer: !CI,
  },
  fullyParallel: true,
  forbidOnly: Boolean(CI),
  workers: CI ? 4 : 2,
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
