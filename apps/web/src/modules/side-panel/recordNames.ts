import { atom, useSetAtom } from 'jotai';
import { type RefObject, useContext, useLayoutEffect } from 'react';
import { SidePanelRecordPathContext } from './recordView';

/** What each record open in the panel is called, by its panel path, for the way back to it. */
export const recordNamesState = atom<Record<string, string>>({});

/**
 * Keeps the name `ref`'s heading shows, whoever draws it: a plugin's title loads, and changes when
 * a member edits it.
 */
export const useKeepRecordName = (ref: RefObject<HTMLElement | null>) => {
  const path = useContext(SidePanelRecordPathContext);
  const setNames = useSetAtom(recordNamesState);

  useLayoutEffect(() => {
    const heading = ref.current;

    if (!heading || path === null) return undefined;

    const keep = () => {
      const name = heading.textContent?.trim() ?? '';

      setNames((names) => (names[path] === name ? names : { ...names, [path]: name }));
    };

    keep();

    const changed = new MutationObserver(keep);

    changed.observe(heading, { characterData: true, childList: true, subtree: true });

    return () => changed.disconnect();
  }, [ref, path, setNames]);
};
