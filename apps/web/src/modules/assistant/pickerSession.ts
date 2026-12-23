import { atom, useStore } from 'jotai';
import { useLocation, useNavigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import type { Capture } from './pageSelection';

/** The draft (`owner`) a member is selecting parts for, and the page they go back to. */
interface Picking {
  owner: string;
  limit: number;
  from: string;
  /** The history state of `from`, which holds a side panel's tab. */
  state: unknown;
  /** Set when they are done: the parts, and the page they left. */
  result: { parts: Capture[]; at: string } | null;
}

export const pickingState = atom<Picking | null>(null);

/** What came back, until the draft it is for takes it. */
export const pickedState = atom<{ owner: string; parts: Capture[] } | null>(null);

/** Whether the member is selecting parts for the draft, or just did and it hasn't taken them. */
export const usePickingFor = () => {
  const store = useStore();

  return (owner: string) =>
    [store.get(pickingState), store.get(pickedState)].some((pick) => pick?.owner === owner);
};

/** A chat has no workspace page under it to select from. */
export const isChatPage = (pathname: string) =>
  pathname === paths.assistant || /^\/(?:channels|chat|ai-team)(?:\/|$)/.test(pathname);

/** Ends the selection with `parts` (none cancels it) and goes back to where it started. */
export const useFinishPicking = () => {
  const store = useStore();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const at = pathname + search;

  return (parts: Capture[]) => {
    const picking = store.get(pickingState);

    if (!picking || picking.result) return;

    store.set(pickingState, { ...picking, result: { parts, at } });

    if (at !== picking.from) void navigate(picking.from, { state: picking.state, replace: true });
  };
};
