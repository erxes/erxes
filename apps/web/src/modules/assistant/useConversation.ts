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
  type AssistantTab,
  assistantAskState,
  assistantUnreadState,
  takeAskAction,
} from './assistantState';
import { agentRefOf } from './chatAgent';
import type { ComposerBlock, ComposerMessage } from './Composer';
import { sendRequest } from './modelChoice';
import { withPageMap } from './pageMap';
import { replyEnded, type Sent } from './replyEnded';
import { type TranscriptMessage, transcriptOf } from './transcriptRows';
import { useHistory } from './useHistory';
import { useLivePageActions } from './useLivePageActions';
import { useModelRun } from './useModelRun';
import { conversationOptions, shownView, useThread } from './useThread';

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

/**
 * When a reply ends: marks it unread in a closed panel and refreshes what it may have changed.
 * Call the returned function on each send, so a reply that ends before the panel sees it run counts.
 */
const useRunRefresh = (
  transcript: ReturnType<typeof transcriptOf>,
  open: boolean,
  threadId: string | null,
) => {
  const client = useQueryClient();
  const setUnread = useSetAtom(assistantUnreadState);
  const previous = useRef(transcript.running);
  const sent = useRef<Sent | null>(null);
  const { running, messages } = transcript;

  const looked = useEffectEvent(
    (now: boolean, shown: TranscriptMessage[], watched: string | null) => {
      const wasRunning = previous.current;

      previous.current = now;

      const ended = replyEnded({
        running: now,
        wasRunning,
        messages: shown,
        threadId: watched,
        sent: sent.current,
      });

      if (!ended) return;

      sent.current = null;

      if (!open) setUnread(true);

      void client.invalidateQueries({ queryKey: orpc.assistant.thread.key() });
      void client.invalidateQueries({ queryKey: orpc.assistant.threads.key() });

      if (transcript.changed) {
        void client.invalidateQueries({
          predicate: (query) => !matchQuery({ queryKey: orpc.assistant.key() }, query),
        });
      }
    },
  );

  useEffect(() => looked(running, messages, threadId), [running, messages, threadId]);

  return (from: number) => {
    sent.current = { threadId, from };
  };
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

export const useConversation = (
  tab: AssistantTab,
  onThreadId: (threadId: string) => void,
  open: boolean,
  page: AssistantPage | null,
) => {
  const model = useModelRun();
  const thread = useThread(tab.threadId);
  const watch = useQuery(conversationOptions(tab.threadId));
  const [startedEmpty] = useState(tab.threadId === null);
  const transcript = transcriptOf(shownView(watch.data));

  const history = useHistory(tab.threadId, watch.data, transcript.messages);

  const send = useMutation(orpc.assistant.send.mutationOptions());
  const stopper = useStopReply(tab.threadId, send.isPending);

  /** A new chat learns its thread from the reply to its first message, then watches it. */
  const sent = ({ threadId }: { threadId: string }) => {
    stopper.started(threadId);

    if (threadId !== tab.threadId) onThreadId(threadId);
    else void watch.refetch({ cancelRefetch: false });
  };

  const busy = transcript.running || send.isPending;

  const armRefresh = useRunRefresh(transcript, open, tab.threadId);
  const armPageActions = useLivePageActions(tab.threadId);

  const agent = agentRefOf(thread.data, tab);

  const sendParts = (parts: AssistantMessagePart[]) => {
    armRefresh(transcript.messages.length);
    armPageActions(transcript.messages.length);
    send.mutate(
      sendRequest({
        threadId: tab.threadId,
        agent,
        parts,
        run: agent ? null : model.run,
        locked: model.locked,
      }),
      { onSuccess: sent },
    );
  };

  const sendMessage = (message: ComposerMessage) => sendParts(partsOf(message));

  const asked = useAtomValue(assistantAskState);
  const takeAsk = useSetAtom(takeAskAction);
  const blank = tab.threadId === null && !agent && transcript.messages.length === 0 && send.isIdle;

  const sendAsked = useEffectEvent((text: string) =>
    sendMessage({ text, mentions: [], page, files: [], selections: [] }),
  );

  /** A question asked from the top bar search is sent once, in a blank chat with the assistant. */
  useEffect(() => {
    if (!asked || !blank) return;

    const text = takeAsk();

    if (text) sendAsked(text);
  }, [asked, blank, takeAsk]);

  const block: ComposerBlock = model.noKey ? 'no-key' : null;

  return {
    model,
    agent,
    thread,
    watch,
    transcript,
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
      onAsk: (text: string) => sendMessage({ text, mentions: [], page, files: [], selections: [] }),
    },
  };
};
