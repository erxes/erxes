import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { paths } from '~/lib/paths';

/** The last address outside settings: where "Exit settings" goes. */
let returnTo: string = paths.home;

/**
 * Keeps the return address current; `MainLayout` calls it on every page. A history distance
 * would miscount, since nuqs adds entries for query changes without advancing the router's index.
 */
export const useSettingsReturn = () => {
  const { pathname, search } = useLocation();

  useEffect(() => {
    if (!pathname.startsWith(paths.settings.root)) returnTo = pathname + search;
  }, [pathname, search]);
};

/** Where "Exit settings" goes: the last address outside settings, or home. */
export const settingsReturnTo = () => returnTo;
