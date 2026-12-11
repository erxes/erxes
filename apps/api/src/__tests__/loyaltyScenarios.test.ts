import { expiryFuzz, loyaltyScenarios } from '@erxes/plugin-sdk/testing';
import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useLoyaltyDriver } from './loyalty.fixture';

// The scenarios the SDK's loyalty double runs, against core's API: plugins test against the
// double, so the two answer alike.
describe('loyalty, as plugins see it through the SDK double', { timeout: 600_000 }, () => {
  useTestDatabase();

  const driver = useLoyaltyDriver();

  it.each(loyaltyScenarios)('core answers: $name', async (scenario) => {
    await expect(scenario.run(await driver())).resolves.toBeUndefined();
  });

  it('never expires more than a lots model would, by any daily run', async () => {
    const seen = await expiryFuzz(await driver(), { runs: 6, steps: 30, seed: 1 });

    // Not vacuous: points expired, and daily runs compared.
    expect(seen.dailies).toBeGreaterThan(6);
    expect(seen.expired).toBeGreaterThan(0);
  });
});
