import type { assistantThreads } from '@erxes/core-db';

export type RunKind = 'personal' | 'employee_chat' | 'work' | 'workflow' | 'channel' | 'note';

interface ThreadOfRun {
  purpose: (typeof assistantThreads.$inferSelect)['purpose'];
  actsAs: string | null;
  background: boolean;
  workId: string | null;
}

export const runKindOf = ({ purpose, actsAs, background, workId }: ThreadOfRun): RunKind => {
  if (purpose === 'work' || workId) return 'work';

  if (purpose === 'workflow' || purpose === 'channel' || purpose === 'note') return purpose;

  if (!actsAs) return 'personal';

  return background ? 'note' : 'employee_chat';
};

export const isInteractive = (kind: RunKind) => kind === 'personal' || kind === 'employee_chat';

export const delegates = (kind: RunKind) =>
  kind === 'employee_chat' || kind === 'work' || kind === 'workflow';
