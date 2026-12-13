import { atomWithStorage } from 'jotai/utils';

export const tasksViewAtom = atomWithStorage<'list' | 'grid' | 'timeline'>(
  'tasksView',
  'list',
  undefined,
  { getOnInit: true },
);
