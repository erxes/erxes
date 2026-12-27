import type { ChatCall, ChatCallEntry } from '@erxes/core-contract';
import { CORE_API_PREFIX } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { atom, useAtomValue, useStore } from 'jotai';
import { liveOptions } from '~/lib/live';
import { useChatAction } from '../useChat';
import { CallSession } from './callSession';

/** The call this tab is in, and its sound and picture. */
export interface CurrentCall {
  call: ChatCall;
  session: CallSession;
}

const currentCallState = atom<CurrentCall | null>(null);

export const useCurrentCall = () => useAtomValue(currentCallState);

/** Calls ringing or going on in the member's conversations. */
export const useLiveCalls = () =>
  useQuery(orpc.chatCalls.live.queryOptions({ ...liveOptions(['chat']) }));

/** Leaves a call as the tab closes, when an ordinary request would be dropped. */
export const leaveFromClosingTab = (id: string) =>
  void fetch(`${CORE_API_PREFIX}/chat/calls/${id}/leave`, {
    method: 'POST',
    keepalive: true,
    credentials: 'same-origin',
  });

/** Starting, answering, declining and hanging up. One call at a time: a new one ends the last. */
export const useCallActions = () => {
  const store = useStore();
  const client = useQueryClient();
  const { failed } = useChatAction();

  const refresh = () => client.invalidateQueries({ queryKey: orpc.chatCalls.live.key() });

  const leave = useMutation(
    orpc.chatCalls.leave.mutationOptions({ onSuccess: refresh, onError: failed }),
  );

  /** Closes the window of a call; `over` when the server ended it already. */
  const hangUp = ({ over = false } = {}) => {
    const current = store.get(currentCallState);

    if (!current) return;

    current.session.close();
    store.set(currentCallState, null);

    if (!over) leave.mutate({ id: current.call.id });
  };

  const enter = ({ call, url, token }: ChatCallEntry) => {
    const last = store.get(currentCallState);

    if (last?.call.id === call.id) last.session.close();
    else hangUp();

    const session = new CallSession(call.kind);

    session.open({ url, token });
    store.set(currentCallState, { call, session });
    void refresh();
  };

  const options = { onSuccess: enter, onError: failed };

  return {
    start: useMutation(orpc.chatCalls.start.mutationOptions(options)),
    join: useMutation(orpc.chatCalls.join.mutationOptions(options)),
    decline: useMutation(
      orpc.chatCalls.decline.mutationOptions({ onSuccess: refresh, onError: failed }),
    ),
    hangUp,
  };
};
