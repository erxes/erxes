import { useAtom, useAtomValue, useStore } from 'jotai';
import { stored, useConfirm } from 'erxes-ui';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { hasUnsavedChanges } from '~/lib/useLeaveWarning';
import { useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { paths } from '~/lib/paths';
import { pickingState } from '~/modules/assistant/pickerSession';
import { appOfPath, type NavApp, SETTINGS_APP, useNavApps } from './apps';

/** App ids open as tabs, in order. */
const openTabsState = stored({
  key: 'erxes:tabs:open',
  schema: z.array(z.string()),
  initial: [],
});

/** Where each app was last, the latest at the end, so switching back returns there. */
const lastLocationState = stored({
  key: 'erxes:tabs:last',
  schema: z.record(z.string(), z.string()),
  initial: {},
});

/** Finds the page of the app the member used last, else their first app. */
export const useLastAppPath = () => {
  const store = useStore();
  const apps = useNavApps();

  return () => {
    const last = store.get(lastLocationState);
    const recent = Object.keys(last).findLast((id) => apps.some((app) => app.id === id));
    const app = apps.find(({ id }) => id === recent) ?? apps[0] ?? SETTINGS_APP;

    return last[app.id] ?? paths.app(app.path);
  };
};

/** Closing the open page's tab (`leaving`) with unsaved changes on it asks first. */
const useLeaveConfirm = () => {
  const { t } = useTranslation('common', { keyPrefix: 'navigation' });
  const { confirm } = useConfirm();

  return (leaving: boolean, then: () => void) => {
    if (!leaving || !hasUnsavedChanges()) return then();

    void confirm({
      message: t('close-unsaved', 'Close with unsaved changes?'),
      options: {
        description: t('close-unsaved-description', 'This page has changes that aren’t saved yet.'),
        okLabel: t('close-unsaved-ok', 'Close'),
      },
    }).then(then);
  };
};

/**
 * Browser-like app tabs: opening an app adds a tab, a tab
 * remembers where it was, closing the active tab moves to its neighbour.
 */
export const useAppTabs = (apps: NavApp[]) => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const confirmLeave = useLeaveConfirm();
  const [openIds, setOpenIds] = useAtom(openTabsState);
  const [lastLocation, setLastLocation] = useAtom(lastLocationState);
  const routeApp = appOfPath([...apps, SETTINGS_APP], pathname);
  // Pages the member selects parts of show in the picker's tab, and open none of their own.
  const picking = useAtomValue(pickingState) !== null;

  useEffect(() => {
    if (!routeApp || picking) return;

    // A print page (`/<app>/print/...`) opens in its own browser tab, so the app tab never
    // returns to it.
    if (!pathname.startsWith(`/${routeApp.path}/print/`)) {
      setLastLocation((previous) => {
        if (
          previous[routeApp.id] === pathname + search &&
          Object.keys(previous).at(-1) === routeApp.id
        )
          return previous;

        const { [routeApp.id]: _, ...others } = previous;

        return { ...others, [routeApp.id]: pathname + search };
      });
    }

    if (routeApp.id !== SETTINGS_APP.id) {
      setOpenIds((previous) =>
        previous.includes(routeApp.id) ? previous : [...previous, routeApp.id],
      );
    }
  }, [routeApp, picking, pathname, search, setLastLocation, setOpenIds]);

  const go = (path: string) => {
    void navigate(path);
  };

  const open = (app: NavApp) => go(lastLocation[app.id] ?? paths.app(app.path));

  const leave = (rest: string[], then: () => void) =>
    confirmLeave(Boolean(routeApp) && !rest.includes(routeApp?.id ?? ''), then);

  const close = (id: string) => {
    const index = openIds.indexOf(id);
    const rest = openIds.filter((openId) => openId !== id);

    leave(rest, () => {
      setOpenIds(rest);

      if (routeApp?.id !== id) return;

      const neighbour = apps.find((app) => app.id === (rest[index] ?? rest[index - 1]));

      if (neighbour) open(neighbour);
      else go(paths.home);
    });
  };

  /** Closes tabs and, if the active one went, moves to the first that is left. */
  const keepOnly = (keep: (id: string, index: number) => boolean) => {
    const rest = openIds.filter(keep);

    leave(rest, () => {
      setOpenIds(rest);

      if (routeApp && !rest.includes(routeApp.id) && routeApp.id !== SETTINGS_APP.id) {
        const next = apps.find((app) => app.id === rest[0]);

        if (next) open(next);
        else go(paths.home);
      }
    });
  };

  const closeOthers = (id: string) => keepOnly((openId) => openId === id);

  const closeToRight = (id: string) => {
    const index = openIds.indexOf(id);

    keepOnly((_openId, i) => i <= index);
  };

  /** Drag and drop: puts `fromId` where `toId` is. */
  const move = (fromId: string, toId: string) =>
    setOpenIds((previous) => {
      const from = previous.indexOf(fromId);
      const to = previous.indexOf(toId);

      if (from < 0 || to < 0) return previous;

      const next = [...previous];
      next.splice(to, 0, ...next.splice(from, 1));

      return next;
    });

  return {
    routeApp,
    // Tabs of plugins that are still loading (or gone) are kept but not drawn.
    tabs: openIds.flatMap((id) => apps.filter((app) => app.id === id)),
    open,
    close,
    closeOthers,
    closeToRight,
    move,
  };
};
