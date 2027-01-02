import type { ChatChannel, ChatMessage, StreamTyping } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { atom, useAtomValue, useSetAtom } from 'jotai';
import { useRef } from 'react';
import { onTyping } from '~/lib/live';
import { useChannels } from './useChat';

/** A writer's signal goes out at most this often. */
const SIGNAL_EVERY_MS = 3000;

/** How long someone shows as typing after their last signal: two signals, so one may be late. */
const SHOWN_MS = 2 * SIGNAL_EVERY_MS;

/** Who is typing, in every conversation the member is in. */
const typingState = atom<StreamTyping[]>([]);

typingState.onMount = (set) => {
  const stop = onTyping((signal) => {
    set((current) => [
      ...current.filter(
        (other) =>
          other.userId !== signal.userId ||
          other.channelId !== signal.channelId ||
          other.threadId !== signal.threadId,
      ),
      signal,
    ]);
    // A newer signal has taken this one's place by then, unless they stopped.
    setTimeout(() => set((current) => current.filter((other) => other !== signal)), SHOWN_MS);
  });

  return () => {
    stop();
  };
};

/** Whether what was sent at `sentAt` came after the signal, so the typing it told of is over. */
const isOver = (signal: StreamTyping, sentAt: string) => Date.parse(sentAt) > Date.parse(signal.at);

/**
 * Who is typing in a conversation, or in one of its threads. Their message takes their place the
 * moment it shows.
 */
export const useTyping = ({
  channelId,
  threadId,
  messages,
}: {
  channelId: string;
  threadId: string | null;
  messages: Pick<ChatMessage, 'userId' | 'createdAt'>[];
}) =>
  useAtomValue(typingState)
    .filter(
      (signal) =>
        signal.channelId === channelId &&
        signal.threadId === threadId &&
        !messages.some(
          (message) => message.userId === signal.userId && isOver(signal, message.createdAt),
        ),
    )
    // Each signal moves its writer to the end; on screen they keep their places.
    .toSorted((a, b) => a.userId.localeCompare(b.userId));

/** The AI employee of a direct chat was stopped: no message comes to end its typing. */
export const useStoppedTyping = () => {
  const setTyping = useSetAtom(typingState);

  return (channelId: string) =>
    setTyping((current) => current.filter((signal) => signal.channelId !== channelId));
};

type Listed = Pick<ChatChannel, 'id' | 'lastMessageAt'>;

/** Whether the conversation got a message since, as its row in a list knows. */
const wroteIn = (channel: Listed | undefined, signal: StreamTyping) =>
  signal.threadId === null &&
  Boolean(channel?.lastMessageAt && isOver(signal, channel.lastMessageAt));

/** Who writes to the member anywhere now. */
export const useWriterIds = () => {
  const signals = useAtomValue(typingState);
  const channels = useChannels().data?.data ?? [];

  return signals
    .filter((signal) => {
      const channel = channels.find(({ id }) => id === signal.channelId);

      return !wroteIn(channel, signal);
    })
    .map(({ userId }) => userId);
};

/** Whether someone is typing in the conversation, for its row in a list. */
export const useSomeoneTyping = (channel: Listed) =>
  useAtomValue(typingState).some(
    (signal) =>
      signal.channelId === channel.id && signal.threadId === null && !wroteIn(channel, signal),
  );

/** Tells the conversation (or the thread) that the member is typing, until they `stop`. */
export const useTypingSignal = (channelId: string, threadId: string | undefined) => {
  const { mutate } = useMutation(orpc.chat.typing.mutationOptions({ onError: () => undefined }));
  const last = useRef(0);

  return {
    signal: () => {
      const now = Date.now();

      if (now - last.current < SIGNAL_EVERY_MS) return;

      last.current = now;
      mutate({ id: channelId, threadId });
    },
    /** What they write next is a new message, told at once. */
    stop: () => {
      last.current = 0;
    },
  };
};
