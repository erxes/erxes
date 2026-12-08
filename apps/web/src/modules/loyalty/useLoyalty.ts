import type { LoyaltyBalance, LoyaltyProgram } from '@erxes/core-contract';
import { isApiError, messageOf, orpc } from '@erxes/core-contract/client';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormat } from 'erxes-ui';
import { useState } from 'react';
import { useCan } from '~/modules/auth/session';
import { type LoyaltyT, useLoyaltyT } from './i18n';

/** Whose points: a customer or a company, as the loyalty calls name them. */
export type LoyaltyOwner = Pick<LoyaltyBalance, 'ownerType' | 'ownerId'>;

/** What the member may do: see points (loyalty.view), set programmes up, correct points. */
export const useLoyaltyAccess = () => {
  const can = useCan();

  return {
    view: can('loyalty.view'),
    manage: can('loyalty.manage'),
    adjust: can('loyalty.adjust'),
  };
};

// Settings and the Points tab read the same list: archived programmes name old entries.
const ALL_PROGRAMS = { includeArchived: true };

/** Every programme, archived ones too, oldest first. */
export const usePrograms = () => {
  const { view } = useLoyaltyAccess();

  return useQuery(
    orpc.loyaltyPrograms.list.queryOptions({
      input: view ? ALL_PROGRAMS : skipToken,
      staleTime: 60_000,
    }),
  );
};

/**
 * Refreshes what a write moved, or what a refusal says changed: balances, history and the
 * programmes (one archived, or its tiers set to follow points, since the page loaded).
 */
export const useLedgerRefresh = () => {
  const client = useQueryClient();

  return () => {
    void client.invalidateQueries({ queryKey: orpc.loyalty.key() });
    void client.invalidateQueries({ queryKey: orpc.loyaltyPrograms.key() });
  };
};

/**
 * Puts a saved programme in the list at once, so its page shows it before the refetch, and
 * refreshes the balances its tiers may have moved.
 */
export const useProgramSaved = () => {
  const client = useQueryClient();
  const refresh = useLedgerRefresh();

  return (program: LoyaltyProgram) => {
    client.setQueryData(orpc.loyaltyPrograms.list.queryKey({ input: ALL_PROGRAMS }), (current) =>
      current
        ? {
            data: current.data.some((row) => row.id === program.id)
              ? current.data.map((row) => (row.id === program.id ? program : row))
              : [...current.data, program],
          }
        : current,
    );
    refresh();
  };
};

/** Why a write in a programme was refused, in words: archived, or tiers that follow points. */
export const refusalOf = (error: unknown, t: LoyaltyT) => {
  if (isApiError(error, 'PROGRAM_ARCHIVED')) return t('tab.archived');

  if (isApiError(error, 'TIER_BY_THRESHOLD')) return t('tab.by-threshold');

  return messageOf(error);
};

/** Points as people read them: "1,250 points". */
export const usePoints = () => {
  const t = useLoyaltyT();
  const fmt = useFormat();

  return (points: number) => t('points', { count: points, points: fmt.number(points) });
};

/**
 * A sheet that starts fresh each time it opens: a new `key` to mount it by, which is also the
 * dedupe key of the write it makes, kept while it closes so it animates out.
 */
export const useSheetRun = () => {
  const [run, setRun] = useState({ key: '', open: false });

  return {
    key: run.key,
    open: run.open,
    show: () => setRun({ key: crypto.randomUUID(), open: true }),
    onOpenChange: (open: boolean) => setRun((current) => ({ ...current, open })),
  };
};
