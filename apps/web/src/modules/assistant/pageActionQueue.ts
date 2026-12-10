import type { AssistantPageAction } from '@erxes/core-contract';
import { useSyncExternalStore } from 'react';

export interface PendingAction {
  key: string;
  rowKey: string;
  action: AssistantPageAction;
}

export type PageActionStatus = 'idle' | 'running' | 'done';

let pending: PendingAction | null = null;

const statuses = new Map<string, PageActionStatus>();

const listeners = new Set<() => void>();

const changed = () => listeners.forEach((listener) => listener());

/** Asks the page to run an action once the member is on its page; null drops the request. */
export const requestPageAction = (next: PendingAction | null) => {
  pending = next;
  changed();
};

export const takePageAction = (key: string) => {
  if (pending?.key === key) requestPageAction(null);
};

const pageActionStatus = (rowKey: string) => statuses.get(rowKey) ?? 'idle';

export const setPageActionStatus = (rowKey: string, status: PageActionStatus) => {
  statuses.set(rowKey, status);
  changed();
};

export const dropRunningStatus = (rowKey: string) => {
  if (pageActionStatus(rowKey) === 'running') setPageActionStatus(rowKey, 'idle');
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const usePendingPageAction = () => useSyncExternalStore(subscribe, () => pending);

export const usePageActionStatus = (rowKey: string) =>
  useSyncExternalStore(subscribe, () => pageActionStatus(rowKey));
