import type { LoyaltyScenario } from './scenarioKit';
import { expiryScenarios } from './scenarios/expiry';
import { mergeScenarios } from './scenarios/merges';
import { programScenarios } from './scenarios/programs';
import { reversalScenarios } from './scenarios/reversals';
import { tierScenarios } from './scenarios/tiers';
import { writeScenarios } from './scenarios/writes';

/**
 * Loyalty's rules as calls and what they answer, written once: the SDK's double runs them, and
 * core runs them against its API, so the two answer alike. Give each scenario a fresh driver.
 *
 *   for (const scenario of loyaltyScenarios) it(scenario.name, () => scenario.run(driver()));
 */
export const loyaltyScenarios: readonly LoyaltyScenario[] = [
  ...programScenarios,
  ...writeScenarios,
  ...reversalScenarios,
  ...tierScenarios,
  ...expiryScenarios,
  ...mergeScenarios,
];
