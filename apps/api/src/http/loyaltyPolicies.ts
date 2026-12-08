import { needs } from './policyRules';

const read = { member: 'loyalty.view', plugin: 'loyalty:read' } as const;

/**
 * Loyalty in the access map (`./policies`): members read with loyalty.view, set programmes up
 * with loyalty.manage and correct points with loyalty.adjust; plugins read with loyalty:read and
 * earn, spend, reverse and set tiers with loyalty:write, in the programmes that name them (the
 * services check that: 403 SOURCE_NOT_ALLOWED). Members never earn, spend or reverse; plugins
 * never adjust or set programmes up.
 */
export const LOYALTY_ACCESS = {
  'loyaltyPrograms.list': read,
  'loyaltyPrograms.create': needs('loyalty.manage'),
  'loyaltyPrograms.update': needs('loyalty.manage'),
  'loyaltyPrograms.archive': needs('loyalty.manage'),
  'loyalty.balance': read,
  'loyalty.entries': read,
  'loyalty.earn': { plugin: 'loyalty:write' },
  'loyalty.spend': { plugin: 'loyalty:write' },
  'loyalty.reverse': { plugin: 'loyalty:write' },
  'loyalty.adjust': needs('loyalty.adjust'),
  'loyalty.setTier': { member: 'loyalty.adjust', plugin: 'loyalty:write' },
} as const;
