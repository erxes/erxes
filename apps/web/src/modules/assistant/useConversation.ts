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
import { useSession } from '~/modules/auth/session';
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
import { type WaitingMessage, type WhenBusy, waitingKey, wordsBy } from './waitingMessages';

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
    void client.invalidateQueries({ queryKey: orpc.assistant.memories.key() });
    void client.invalidateQueries({ queryKey: orpc.agents.memories.key() });

    if (transcript.changed) {
      void client.invalidateQueries({
        predicate: (query) => !matchQuery({ queryKey: orpc.assistant.key() }, query),
      });
    }
  });
};

/**
 * Stops the reply, and once more when a message on its way then got in, which would start the next.
 * It gives back the member's words that waited, once: Stop may be pressed again before they leave.
 */
const useStopReply = (
  threadId: string | null,
  { send, arrivedAs }: Pick<ReturnType<typeof useOutgoing>, 'send' | 'arrivedAs'>,
) => {
  const { toast } = useToast();
  const { user } = useSession();
  const wanted = useRef(false);
  const givenBack = useRef(new Set<string>());
  const onItsWay = `sent-${send.submittedAt}`;
  const keyOf = ({ id }: WaitingMessage) => (id === null ? onItsWay : waitingKey(id));

  useEffect(() => {
    if (arrivedAs && givenBack.current.has(onItsWay)) givenBack.current.add(arrivedAs);
  }, [arrivedAs, onItsWay]);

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
    refused: () => {
      wanted.current = false;
    },
    stop: (waiting: WaitingMessage[]) => {
      if (threadId) stopThread.mutate({ id: threadId });

      wanted.current = send.isPending;

      const left = waiting.filter((message) => !givenBack.current.has(keyOf(message)));

      for (const message of left) givenBack.current.add(keyOf(message));

      return wordsBy(user.id, left);
    },
  };
};

/**
 * A question asked from elsewhere: for this tab by name, or for any chat with the assistant. A
 * blank chat it is for shows it and takes it, once.
 */
const useAsked = (tab: AssistantTab, blank: boolean, page: AssistantPage | null) => {
  const asked = useAtomValue(assistantAskState);
  const take = useSetAtom(takeAskAction);
  const mine = asked?.tab === undefined || asked.tab === tab.key;

  const waits = blank && mine && asked !== null;

  return {
    waits,
    parts: waits ? partsOf(asWhole(asked, page)) : undefined,
    take: () => {
      const message = take();

      return message ? asWhole(message, page) : null;
    },
  };
};

/** The chat's thread, and who answers in it. */
const useWho = (tab: AssistantTab) => {
  const thread = useThread(tab.threadId);

  return {
    thread,
    agent: agentRefOf(thread.data, tab),
    actsAs: thread.data?.actsAs ?? null,
  };
};

/** What a chat does as its replies come in and end. */
const useReplies = (
  transcript: ReturnType<typeof transcriptOf>,
  threadId: string | null,
  open: boolean,
) => {
  useRunRefresh(transcript, open);
  useSeenReply(open ? threadId : null, transcript.answer);
  useSubagentRefresh(transcript);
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
  const { thread, agent, actsAs } = useWho(tab);
  const watch = useQuery(conversationOptions(tab.threadId));
  const [startedEmpty] = useState(tab.threadId === null);
  const transcript = transcriptOf(shownView(watch.data));

  const history = useHistory(tab.threadId, watch.data, transcript.messages);

  const { send, arrivedAs, shown } = useOutgoing(transcript, watch.isError);
  const stopper = useStopReply(tab.threadId, { send, arrivedAs });

  const sent = {
    /** A new chat learns its thread from the reply to its first message, then watches it. */
    onSuccess: ({ threadId }: { threadId: string }) => {
      stopper.started(threadId);

      if (threadId !== tab.threadId) onThreadId(threadId);
      else void watch.refetch({ cancelRefetch: false });
    },
    onError: stopper.refused,
  };

  useReplies(transcript, tab.threadId, open);
  const armPageActions = useLivePageActions(tab.threadId);

  const sendParts = (parts: AssistantMessagePart[], when: WhenBusy = 'followUp') => {
    armPageActions(transcript.messages.length);
    send.mutate(
      sendRequest({
        threadId: tab.threadId,
        agent,
        actsAs,
        parts,
        run: agent ? null : model.run,
        locked: model.locked,
        whenBusy: transcript.running ? when : undefined,
      }),
      sent,
    );
  };

  const sendMessage = (message: ComposerMessage, when?: WhenBusy) =>
    sendParts(partsOf(message), when);

  const unsent = transcript.messages.length === 0 && send.isIdle;

  const asked = useAsked(tab, takesAsks && !agent && tab.threadId === null && unsent, page);

  const sendAsked = useEffectEvent(() => {
    const message = asked.take();

    if (message) sendMessage(message);
  });

  useEffect(() => {
    if (asked.waits) sendAsked();
  }, [asked.waits]);

  const { messages, waiting, busy } = shown(asked.parts);
  const block: ComposerBlock = model.noKey ? 'no-key' : null;

  return {
    model,
    agent,
    actsAs,
    thread,
    watch,
    transcript: { ...transcript, messages, waiting },
    history,
    loaded: startedEmpty || watch.status !== 'pending',
    busy,
    block,
    send: sendMessage,
    sendError: send.error,
    retry: () => {
      if (send.variables) send.mutate(send.variables, sent);
    },
    /** The conversation is there to add to, once the message before has reached it. */
    addsWhileBusy: transcript.running && !send.isPending,
    /** Stops the reply, and gives back the member's words that waited for it. */
    stop: () => stopper.stop(waiting),
    actions: {
      busy,
      onAction: (action: AssistantAction, label: string, files: AssistantAttachment[] = []) =>
        sendParts(actionParts(action, label, page, files)),
      onAsk: (text: string) => sendMessage(asWhole({ text }, page)),
    },
  };
};
