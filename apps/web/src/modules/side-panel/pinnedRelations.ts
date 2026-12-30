import { stored } from 'erxes-ui';
import { useAtom } from 'jotai';
import { z } from 'zod';

/** The relation lists the member keeps as tabs, on every record, by `<plugin>:<name>`. */
const pinnedRelationsState = stored<string[]>({
  key: 'erxes:side-panel:pinned-relations',
  schema: z.array(z.string()),
  initial: [],
});

export const usePinnedRelations = () => {
  const [pinned, setPinned] = useAtom(pinnedRelationsState);

  return {
    isPinned: (value: string) => pinned.includes(value),
    togglePin: (value: string) =>
      setPinned(
        pinned.includes(value) ? pinned.filter((entry) => entry !== value) : [...pinned, value],
      ),
  };
};
