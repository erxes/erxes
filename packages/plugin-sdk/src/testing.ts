/**
 * For a plugin's tests: a double of core's loyalty points, and the scenarios that keep it
 * honest. It imports no test framework.
 *
 *   import { loyaltyDouble } from '@erxes/plugin-sdk/testing';
 *
 *   const double = loyaltyDouble();
 *   vi.mock('#/core.ts', () => ({
 *     core: { forOrg: (orgId: string) => ({ ...double.forOrg(orgId, { plugin: 'sales' }) }) },
 *   }));
 *   const program = await double.addProgram(orgId, { name: 'Club', pointValue: 100, plugins: ['sales'] });
 *   // the plugin earns and spends through core.forOrg(orgId).loyalty
 *   double.advance({ months: 13 });
 *   double.runDaily();
 *   expect(double.changed(orgId).at(-1)?.entry?.kind).toBe('expire');
 *
 * Core runs the same scenarios against its API (`loyaltyScenarios`, and `expiryFuzz` against
 * the lots model, each with a `LoyaltyDriver` of its own), so the double answers as core does.
 */
export { expiryFuzz, type FuzzSeen } from './testing/expiryFuzz';

export {
  type LoyaltyCaller,
  type LoyaltyClients,
  type LoyaltyDouble,
  loyaltyDouble,
  type LoyaltyPermission,
  type LoyaltyProgramSeed,
  type LoyaltyScope,
} from './testing/loyaltyDouble';

export { loyaltyScenarios } from './testing/loyaltyScenarios';

export type { LoyaltyDriver, LoyaltyScenario } from './testing/scenarioKit';
