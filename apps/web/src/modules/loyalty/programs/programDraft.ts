import type { LoyaltyProgram } from '@erxes/core-contract';
import { tiersByThreshold } from '@erxes/core-contract/loyaltyRules';
import { fromAmountInput, toAmountInput } from 'erxes-ui';

// A programme as its form holds it, and the requests the form sends. Numbers are typed in, so an
// empty one is `''`; the point value is money in the currency's main unit (1.50).

/** A number as typed: `''` while empty. */
export type Typed = number | '';

/** How owners get a tier: by the points they earn (thresholds), or set by members and plugins. */
type TierMode = 'points' | 'manual';

interface TierDraft {
  /** A saved tier's key, kept when it is renamed; empty for a new one. */
  key: string;
  name: string;
  /** The points earned it starts at; sent only while tiers follow points. */
  minPoints: Typed;
}

export interface ProgramDraft {
  name: string;
  pointValue: Typed;
  plugins: string[];
  expiryMonths: Typed;
  tierMode: TierMode;
  tiers: TierDraft[];
  tierWindowMonths: Typed;
}

const typed = (value: number | null | undefined): Typed => value ?? '';

const orNull = (value: Typed) => (value === '' ? null : value);

/** A tier added in the form: no key yet, no name, no threshold. */
export const NEW_TIER: TierDraft = { key: '', name: '', minPoints: '' };

/** The form's values for `program`, or a new programme's. */
export const draftOf = (program: LoyaltyProgram | undefined, currency: string): ProgramDraft => ({
  name: program?.name ?? '',
  pointValue: program ? Number(toAmountInput(program.pointValue, currency)) : '',
  plugins: program?.plugins ?? [],
  expiryMonths: typed(program?.expiryMonths),
  tierMode:
    program && program.tiers.length > 0 && !tiersByThreshold(program.tiers) ? 'manual' : 'points',
  tiers: (program?.tiers ?? []).map((tier) => ({
    key: tier.key,
    name: tier.name,
    minPoints: typed(tier.minPoints),
  })),
  tierWindowMonths: typed(program?.tierWindowMonths),
});

/**
 * A new tier's key: its name in lower case with its words joined by dashes, unique in the
 * programme. Balances and plugins name a tier by its key, so a saved one keeps its own.
 */
const keyFor = (name: string, taken: Set<string>) => {
  const base = name.trim().toLowerCase().split(/\s+/).join('-').slice(0, 60);
  let key = base;

  for (let next = 2; taken.has(key); next += 1) key = `${base}-${next}`;

  return key;
};

/** The tiers as the API takes them, lowest first: thresholds only while tiers follow points. */
const tiersOf = (draft: ProgramDraft) => {
  const taken = new Set(draft.tiers.map((tier) => tier.key).filter(Boolean));

  return draft.tiers.map((tier) => {
    const key = tier.key || keyFor(tier.name, taken);

    taken.add(key);

    return {
      key,
      name: tier.name.trim(),
      minPoints: draft.tierMode === 'points' ? orNull(tier.minPoints) : null,
    };
  });
};

/** A new programme's request: every setting the form holds. */
export const inputOf = (draft: ProgramDraft, currency: string) => {
  // A window counts thresholds, so it goes only with tiers that follow points.
  const thresholds = draft.tierMode === 'points' && draft.tiers.length > 0;

  return {
    name: draft.name.trim(),
    pointValue: fromAmountInput(String(draft.pointValue), currency),
    plugins: draft.plugins,
    expiryMonths: orNull(draft.expiryMonths),
    tiers: tiersOf(draft),
    tierWindowMonths: thresholds ? orNull(draft.tierWindowMonths) : null,
  };
};

/**
 * What changed from the saved programme's form, as an update sends it: only those settings, so
 * the audit log names what changed and tiers are rechecked only when they did.
 */
export const changesOf = (saved: ProgramDraft, draft: ProgramDraft, currency: string) => {
  const before = inputOf(saved, currency);
  const after = inputOf(draft, currency);

  const same = (field: keyof typeof after) =>
    JSON.stringify(after[field]) === JSON.stringify(before[field]);

  return {
    ...(same('name') ? {} : { name: after.name }),
    ...(same('pointValue') ? {} : { pointValue: after.pointValue }),
    ...(same('plugins') ? {} : { plugins: after.plugins }),
    ...(same('expiryMonths') ? {} : { expiryMonths: after.expiryMonths }),
    ...(same('tiers') ? {} : { tiers: after.tiers }),
    ...(same('tierWindowMonths') ? {} : { tierWindowMonths: after.tierWindowMonths }),
  };
};
