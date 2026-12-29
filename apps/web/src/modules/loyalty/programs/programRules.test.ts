// @vitest-environment happy-dom
import { LOYALTY_MONTHS_MAX, LOYALTY_POINTS_MAX } from '@erxes/core-contract/loyaltyRules';
import { expect, it } from 'vite-plus/test';
import { draftOf } from './programDraft';
import { programRules } from './programRules';

const rules = programRules({ t: (key) => key, currency: 'USD', number: String });

const draft = {
  ...draftOf(undefined, 'USD'),
  name: 'Rewards',
  pointValue: 1,
  tiers: [
    { key: 'base', name: 'Base', minPoints: 0 },
    { key: 'plus', name: 'Plus', minPoints: LOYALTY_POINTS_MAX },
  ],
};

it('accepts the inclusive limits for months and tier thresholds', () => {
  expect(
    rules.safeParse({ ...draft, expiryMonths: 1, tierWindowMonths: LOYALTY_MONTHS_MAX }).success,
  ).toBe(true);
});

it.each([0, 1.5, LOYALTY_MONTHS_MAX + 1])(
  'reports invalid month counts on both fields for %s',
  (months) => {
    const result = rules.safeParse({ ...draft, expiryMonths: months, tierWindowMonths: months });
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ['expiryMonths'],
      ['tierWindowMonths'],
    ]);
  },
);

it('keeps the previous valid threshold after a descending tier', () => {
  const tiers = [10, 5, 9].map((minPoints, index) => ({
    key: String(index),
    name: 'Tier ' + index,
    minPoints,
  }));

  const result = rules.safeParse({ ...draft, tiers });
  expect(result.error?.issues.map((issue) => issue.path)).toEqual([
    ['tiers', 1, 'minPoints'],
    ['tiers', 2, 'minPoints'],
  ]);
});
