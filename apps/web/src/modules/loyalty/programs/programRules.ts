import { LOYALTY_MONTHS_MAX, LOYALTY_POINTS_MAX } from '@erxes/core-contract/loyaltyRules';
import { fromAmountInput } from 'erxes-ui';
import { z } from 'zod';
import type { LoyaltyT } from '../i18n';
import type { ProgramDraft, Typed } from './programDraft';

// What the programme form checks before it saves, each on the field that fixes it. The API
// checks the same and its refusals land on the same fields; these say it in the member's words.

type Fail = (path: (string | number)[], message: string) => void;

/** What the checks need: the words, the organisation's currency and its numbers' format. */
interface Check {
  t: LoyaltyT;
  currency: string;
  number: (value: number) => string;
}

const isWhole = (value: Typed, min: number, max: number): value is number =>
  value !== '' && Number.isInteger(value) && value >= min && value <= max;

/** A count of months typed, or none. */
const checkMonths = (value: Typed, path: string, fail: Fail, { t }: Check) => {
  if (value !== '' && !isWhole(value, 1, LOYALTY_MONTHS_MAX)) fail([path], t('errors.months'));
};

/** Each tier named, once; while tiers follow points, each starts above the one before it. */
const checkTiers = (draft: ProgramDraft, fail: Fail, check: Check) => {
  const { t } = check;
  const names = draft.tiers.map((tier) => tier.name.trim().toLowerCase());

  names.forEach((name, index) => {
    if (!name) fail(['tiers', index, 'name'], t('errors.tier-name'));
    else if (names.indexOf(name) !== index) fail(['tiers', index, 'name'], t('errors.tier-twice'));
  });

  if (draft.tierMode !== 'points' || !draft.tiers.length) return;

  // Thresholds go on every tier or on none, and rise from the lowest.
  draft.tiers.reduce<number | null>((below, { minPoints }, index) => {
    if (!isWhole(minPoints, 0, LOYALTY_POINTS_MAX)) {
      fail(['tiers', index, 'minPoints'], t('errors.tier-from'));

      return below;
    }

    if (below !== null && minPoints <= below) {
      fail(['tiers', index, 'minPoints'], t('errors.tier-rising', { below: check.number(below) }));

      return below;
    }

    return minPoints;
  }, null);

  checkMonths(draft.tierWindowMonths, 'tierWindowMonths', fail, check);
};

/** The programme form's resolver: every problem on the field that fixes it. */
export const programRules = (check: Check) =>
  z.custom<ProgramDraft>().superRefine((draft, issues) => {
    const fail: Fail = (path, message) => issues.addIssue({ code: 'custom', path, message });
    const { t, currency } = check;

    if (!draft.name.trim()) fail(['name'], t('errors.name'));

    // Money per point in minor units: a fraction of the smallest coin is no value.
    if (draft.pointValue === '' || fromAmountInput(String(draft.pointValue), currency) < 1) {
      fail(['pointValue'], t('errors.point-value'));
    }

    checkMonths(draft.expiryMonths, 'expiryMonths', fail, check);
    checkTiers(draft, fail, check);
  });
