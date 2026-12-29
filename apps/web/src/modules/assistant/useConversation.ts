import type {
  AssistantAction,
  AssistantAttachment,
  AssistantMessagePart,
  AssistantPage,
} from '@erxes/core-contract';
import { matchQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { messageOf, orpc } from '@erxes/core-contract/client';
import {
  type AskedMessage,
  type AssistantTab,
  assistantAskState,
  assistantUnreadState,
  takeAskAction,
} from './assistantState';
import { agentRefOf } from './chatAgent';
import type { ComposerBlock, ComposerMessage } from './Composer';
import { sendRequest } from './modelChoice';
import { withPageMap } from './pageMap';
import { transcriptOf } from './transcriptRows';
import { useHistory } from './useHistory';
import { useLivePageActions } from './useLivePageActions';
import { useModelRun } from './useModelRun';
import { useOutgoing } from './useOutgoing';
import { useSeenReply } from './useSeenReply';
import { useSubagentRefresh } from './useSubagents';
import { conversationOptions, shownView, useThread } from './useThread';

/**
 * Calls `onEnded` when a run stops. A run can end before the panel ever shows it running, so a
 * new reply that changed records (`changedReply`, its key) ends it too. One shown when the
 * panel mounted doesn't; one that loads after it costs a refetch of the open page.
 */
const useRunEnded = (running: boolean, changedReply: string | undefined, onEnded: () => void) => {
  const previous = useRef(running);
  const handled = useRef(changedReply);
  const ended = useEffectEvent(onEnded);

  useEffect(() => {
    if ((previous.current && !running) || (!running && changedReply !== handled.current)) ended();

    previous.current = running;

    if (!running) handled.current = changedReply;
  }, [running, changedReply]);
};

const partsOf = ({
  text,
  mentions,
  page,
  files,
  selections,
}: ComposerMessage): AssistantMessagePart[] => [
  ...(text ? [{ type: 'text', text }] : []),
  ...(mentions.length ? [{ type: 'data-mentions', data: { mentions } }] : []),
  ...(page ? [{ type: 'data-page', data: withPageMap(page) }] : []),
  ...(files.length ? [{ type: 'data-files', data: { files } }] : []),
  ...(selections.length ? [{ type: 'data-selections', data: { selections } }] : []),
];

/** A message asked from outside the chat's box, with what it leaves out. */
const asWhole = (asked: AskedMessage, page: AssistantPage | null): ComposerMessage => ({
  mentions: [],
  files: [],
  selections: [],
  page,
  ...asked,
});

const actionParts = (
  action: AssistantAction,
  label: string,
  page: AssistantPage | null,
  files: AssistantAttachment[] = [],
): AssistantMessagePart[] => [
  { type: 'text', text: label },
  { type: 'data-action', data: action },
  ...(page ? [{ type: 'data-page', data: withPageMap(page) }] : []),
  ...(files.length ? [{ type: 'data-files', data: { files } }] : []),
];

/** When a reply ends: marks it unread in a closed panel and refreshes what it may have changed. */
const useRunRefresh = (transcript: ReturnType<typeof transcriptOf>, open: boolean) => {
  const client = useQueryClient();
  const setUnread = useSetAtom(assistantUnreadState);
  const changedReply = transcript.changed ? transcript.messages.at(-1)?.key : undefined;

  useRunEnded(transcript.running, changedReply, () => {
    if (!open) setUnread(true);

    void client.invalidateQueries({ queryKey: orpc.assistant.thread.key() });
    void client.invalidateQueries({ queryKey: orpc.assistant.threads.key() });

    if (transcript.changed) {
      void client.invalidateQueries({
        predicate: (query) => !matchQuery({ queryKey: orpc.assistant.key() }, query),
      });
    }
  });
};

/** Stops a reply; a stop pressed before the thread exists is sent once the thread is known. */
const useStopReply = (threadId: string | null, sending: boolean) => {
  const { toast } = useToast();
  const wanted = useRef(false);

  const stopThread = useMutation(
    orpc.assistant.stopThread.mutationOptions({
      onError: (error: Error) => toast({ variant: 'destructive', title: messageOf(error) }),
    }),
  );

  return {
    started: (id: string) => {
      if (wanted.current) stopThread.mutate({ id });

      wanted.current = false;
    },
    stop: () => {
      if (sending) wanted.current = true;
      else if (threadId) stopThread.mutate({ id: threadId });
    },
  };
};

/** A question asked from elsewhere: for this tab by name, or for any chat with the assistant. */
const useAsked = (tab: AssistantTab) => {
  const asked = useAtomValue(assistantAskState);

  const mine = asked?.tab === undefined ? !tab.actsAs : asked.tab === tab.key;

  return { message: mine ? asked : null, take: useSetAtom(takeAskAction) };
};

interface ConversationOptions {
  tab: AssistantTab;
  onThreadId: (threadId: string) => void;
  open: boolean;
  page: AssistantPage | null;
  /** A question asked from elsewhere may start this chat. */
  takesAsks: boolean;
}

export const useConversation = ({
  tab,
  onThreadId,
  open,
  page,
  takesAsks,
}: ConversationOptions) => {
  const model = useModelRun();
  const thread = useThread(tab.threadId);
  const watch = useQuery(conversationOptions(tab.threadId));
  const [startedEmpty] = useState(tab.threadId === null);
  const transcript = transcriptOf(shownView(watch.data));

  const history = useHistory(tab.threadId, watch.data, transcript.messages);

  const { send, shown } = useOutgoing(transcript, watch.isError);
  const stopper = useStopReply(tab.threadId, send.isPending);

  /** A new chat learns its thread from the reply to its first message, then watches it. */
  const sent = ({ threadId }: { threadId: string }) => {
    stopper.started(threadId);

    if (threadId !== tab.threadId) onThreadId(threadId);
    else void watch.refetch({ cancelRefetch: false });
  };

  useRunRefresh(transcript, open);
  useSeenReply(open ? tab.threadId : null, transcript.answer);
  useSubagentRefresh(transcript);
  const armPageActions = useLivePageActions(tab.threadId);

  const agent = agentRefOf(thread.data, tab);
  const actsAs = thread.data?.actsAs ?? tab.actsAs ?? null;

  const sendParts = (parts: AssistantMessagePart[]) => {
    armPageActions(transcript.messages.length);
    send.mutate(
      sendRequest({
        threadId: tab.threadId,
        agent,
        actsAs,
        parts,
        run: agent ? null : model.run,
        locked: model.locked,
      }),
      { onSuccess: sent },
    );
  };

  const sendMessage = (message: ComposerMessage) => sendParts(partsOf(message));

  const unsent = transcript.messages.length === 0 && send.isIdle;

  const blank = takesAsks && !agent && tab.threadId === null && unsent;
  const asked = useAsked(tab);
  const waiting = blank && asked.message ? partsOf(asWhole(asked.message, page)) : undefined;
  const forThis = waiting !== undefined;

  const sendAsked = useEffectEvent(() => {
    const message = asked.take();

    if (message) sendMessage(asWhole(message, page));
  });

  /** It is sent once, in a blank chat with whom it is for. */
  useEffect(() => {
    if (forThis) sendAsked();
  }, [forThis]);

  const { messages, busy } = shown(waiting);
  const block: ComposerBlock = model.noKey ? 'no-key' : null;

  return {
    model,
    agent,
    actsAs,
    thread,
    watch,
    transcript: { ...transcript, messages },
    history,
    loaded: startedEmpty || watch.status !== 'pending',
    busy,
    block,
    send: sendMessage,
    sendError: send.error,
    retry: () => {
      if (send.variables) send.mutate(send.variables, { onSuccess: sent });
    },
    stop: stopper.stop,
    actions: {
      busy,
      onAction: (action: AssistantAction, label: string, files: AssistantAttachment[] = []) =>
        sendParts(actionParts(action, label, page, files)),
      onAsk: (text: string) => sendMessage(asWhole({ text }, page)),
    },
  };
};
