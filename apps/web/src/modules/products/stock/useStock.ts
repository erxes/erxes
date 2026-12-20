import { NO_PLACE } from '@erxes/core-contract';
import { orpc, unitQueries } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { zonedDay } from '~/lib/timeZones';
import { useMinuteClock } from '~/lib/useMinuteClock';
import { useSession } from '~/modules/auth/session';
import { useStockT } from './i18n';

/** A place: a branch and a department, null for none. */
export interface Place {
  branchId: string | null;
  departmentId: string | null;
}

/** A place as list filters take it: `_` for no branch or no department. */
export const placeFilter = ({ branchId, departmentId }: Place) => ({
  branchId: branchId ?? NO_PLACE,
  departmentId: departmentId ?? NO_PLACE,
});

export const samePlace = (a: Place, b: Place) =>
  a.branchId === b.branchId && a.departmentId === b.departmentId;

/** A unit's name, or its id while the units load (or once it is gone). */
const nameOf = (rows: { id: string; name: string }[] | undefined, id: string) =>
  rows?.find((row) => row.id === id)?.name ?? id;

/** A place in words: "Central · Kitchen", "No branch" for stock with no branch. */
export const usePlaceName = () => {
  const t = useStockT();
  const branches = useQuery(unitQueries.list('branch'));
  const departments = useQuery(unitQueries.list('department'));

  return ({ branchId, departmentId }: Place) =>
    [
      branchId ? nameOf(branches.data?.data, branchId) : t('place.no-branch'),
      departmentId && nameOf(departments.data?.data, departmentId),
    ]
      .filter(Boolean)
      .join(' · ');
};

/** The organisation's stock locations, archived ones too (old moves name them). */
export const useStockLocations = () =>
  useQuery(orpc.stockLocations.list.queryOptions({ input: { archived: true } }));

/** Today in the organisation's time zone, `yyyy-MM-dd`, as lots' expiry days are kept. */
export const useOrgToday = () => {
  const now = useMinuteClock();

  return zonedDay(new Date(now), useSession().organization.timezone);
};

/** A lot past its last day of sale. */
export const isExpired = (expiresOn: string | null, today: string) =>
  expiresOn !== null && expiresOn < today;
