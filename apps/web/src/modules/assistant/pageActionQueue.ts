import type { AssistantPageAction } from '@erxes/core-contract';
import { useSyncExternalStore } from 'react';

export interface PendingAction {
  key: string;
  action: AssistantPageAction;
}

let pending: PendingAction | null = null;

const listeners = new Set<() => void>();

/** Asks the page to run an action once the member is on its page; null drops the request. */
export const requestPageAction = (next: PendingAction | null) => {
  pending = next;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const usePendingPageAction = () => useSyncExternalStore(subscribe, () => pending);
