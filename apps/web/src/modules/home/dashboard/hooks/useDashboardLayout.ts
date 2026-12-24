import { storedFamily } from 'erxes-ui';
import { useAtom } from 'jotai';
import { RESET } from 'jotai/utils';
import { z } from 'zod';
import { useCan, useSession } from '~/modules/auth/session';
import {
  DASHBOARD_DEFAULT_LAYOUT,
  DASHBOARD_DEFAULT_LAYOUT_WITHOUT_CHAT,
  DASHBOARD_MAX_ITEMS,
} from '../constants/dashboardGrid';
import { DashboardItem, type TDashboardItem } from '../types/dashboardTypes';

/** The layout is kept in this browser, per user: core has no API to save it. */
const dashboardLayoutState = storedFamily({
  key: 'erxes:home:dashboard:v2',
  schema: z.array(DashboardItem).max(DASHBOARD_MAX_ITEMS).nullable(),
  initial: null,
});

/** The user's saved tiles, or the default layout until they save one. */
export const useDashboardLayout = () => {
  const { user } = useSession();
  const chats = useCan()('assistant.chat');
  const [saved, setSaved] = useAtom(dashboardLayoutState(user.id));

  return {
    items: saved ?? (chats ? DASHBOARD_DEFAULT_LAYOUT : DASHBOARD_DEFAULT_LAYOUT_WITHOUT_CHAT),
    isCustomized: saved !== null,
    save: (items: TDashboardItem[]) =>
      setSaved(items.map(({ id, type, x, y, w, h }) => ({ id, type, x, y, w, h }))),
    reset: () => setSaved(RESET),
  };
};
