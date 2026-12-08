import type { LoyaltyProgram } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCan } from '~/modules/auth/session';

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
const useLedgerRefresh = () => {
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
