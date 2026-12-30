import { storedFamily } from 'erxes-ui';
import { useAtom } from 'jotai';
import { RESET } from 'jotai/utils';
import { z } from 'zod';
import { useSession } from '~/modules/auth/session';
import { DASHBOARD_MAX_ITEMS } from '../constants/dashboardGrid';
import { DashboardItem, type TDashboardItem } from '../types/dashboardTypes';

/** The layout is kept in this browser, per user: core has no API to save it. */
const dashboardLayoutState = storedFamily({
  key: 'erxes:home:dashboard:v2',
  schema: z.array(DashboardItem).max(DASHBOARD_MAX_ITEMS).nullable(),
  initial: null,
});

const NO_TILES: TDashboardItem[] = [];

/** The tiles the user put on Home; none until they add one. */
export const useDashboardLayout = () => {
  const { user } = useSession();
  const [saved, setSaved] = useAtom(dashboardLayoutState(user.id));

  return {
    items: saved ?? NO_TILES,
    isCustomized: saved !== null,
    save: (items: TDashboardItem[]) =>
      setSaved(items.map(({ id, type, x, y, w, h }) => ({ id, type, x, y, w, h }))),
    reset: () => setSaved(RESET),
  };
};
