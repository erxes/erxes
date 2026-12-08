import { loyaltyProgramIssues, type LoyaltyTierInput } from '@erxes/core-contract';
import type { z } from 'zod';
import {
  type DoubleContext,
  fail,
  type Ledger,
  newId,
  type ProgramRow,
  publish,
  tierNow,
  usableProgram,
} from './ledger';

// Programmes, as core keeps them: a new or changed programme rechecks its owners' tiers.

type Tier = z.output<typeof LoyaltyTierInput>;

interface ProgramFields {
  name?: string;
  pointValue?: number;
  plugins?: string[];
  expiryMonths?: number | null;
  tiers?: Tier[];
  tierWindowMonths?: number | null;
}

export const createProgram = (
  ledger: Ledger,
  context: DoubleContext,
  input: ProgramFields & { name: string; pointValue: number },
) => {
  ledger.seq += 1;

  const now = new Date(ledger.clock.now);

  const program: ProgramRow = {
    id: newId(),
    orgId: context.orgId,
    seq: ledger.seq,
    name: input.name,
    pointValue: input.pointValue,
    plugins: input.plugins ?? [],
    expiryMonths: input.expiryMonths ?? null,
    tiers: input.tiers ?? [],
    tierWindowMonths: input.tierWindowMonths ?? null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  ledger.programs.set(program.id, program);

  return program;
};

/**
 * Every owner's tier again after the tiers or window changed: thresholds decide where they
 * are set, and a key the programme no longer has goes where members set tiers.
 */
const recheckTiers = (ledger: Ledger, program: ProgramRow) => {
  for (const row of ledger.balances.values()) {
    if (row.orgId !== program.orgId || row.programId !== program.id) continue;

    const previousTier = row.tier;
    const tier = tierNow(ledger, program, row);

    row.tier = program.tiers.some((known) => known.key === tier) ? tier : null;

    if (row.tier !== previousTier) publish(ledger, row, previousTier, null);
  }
};

export const updateProgram = (
  ledger: Ledger,
  context: DoubleContext,
  input: ProgramFields & { id: string },
) => {
  const program = usableProgram(ledger, context, input.id);
  const { id: _id, ...changes } = input;
  const next = { ...program, ...changes, updatedAt: new Date(ledger.clock.now) };
  const issues = loyaltyProgramIssues(next);

  if (issues.length > 0) throw fail('INVALID_INPUT', 'The request is not valid', { issues });

  ledger.programs.set(program.id, next);

  if (changes.tiers !== undefined || changes.tierWindowMonths !== undefined) {
    recheckTiers(ledger, next);
  }

  return next;
};

export const archiveProgram = (ledger: Ledger, context: DoubleContext, input: { id: string }) => {
  const program = usableProgram(ledger, context, input.id);

  if (!program.archivedAt) {
    program.archivedAt = new Date(ledger.clock.now);
    program.updatedAt = program.archivedAt;
  }

  return program;
};
