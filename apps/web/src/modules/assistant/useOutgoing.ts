import type { AssistantMessagePart } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { memberName } from 'erxes-ui';
import { useState } from 'react';
import { useSession } from '~/modules/auth/session';
import { OUTGOING, type TranscriptMessage, type transcriptOf } from './transcriptRows';
import type { WaitingMessage } from './waitingMessages';

type Transcript = Pick<ReturnType<typeof transcriptOf>, 'messages' | 'running' | 'waiting'>;

/**
 * Sends the member's messages. `outgoing` is the one the conversation does not have yet: the server
 * takes it, and the watch brings it a moment later, so the chat shows it itself until then.
 */
export const useOutgoing = (transcript: Transcript, watchFailed: boolean) => {
  const { user } = useSession();
  /** The send whose message came in: it may leave again, taken back before the reply read it. */
  const [settled, setSettled] = useState(0);

  const latest =
    transcript.waiting.at(-1)?.id ??
    transcript.messages.findLast((row) => row.role === 'user' && row.postedBy === null)?.key;

  const send = useMutation(
    orpc.assistant.send.mutationOptions({ onMutate: () => ({ after: latest }) }),
  );

  const arrived = send.context !== undefined && send.context.after !== latest;

  if (arrived && settled !== send.submittedAt) setSettled(send.submittedAt);

  const withSender = (parts: AssistantMessagePart[]): AssistantMessagePart[] => [
    // The server adds the sender as it takes the message.
    { type: 'data-sender', data: { ...user, name: memberName(user) } },
    ...parts,
  ];

  const rowOf = (parts: AssistantMessagePart[]): TranscriptMessage => ({
    role: 'user',
    key: OUTGOING,
    postedBy: null,
    parts: withSender(parts),
  });

  const outgoing =
    arrived || settled === send.submittedAt ? undefined : send.variables?.message.parts;

  return {
    send,
    /** The chat with the message on its way, or with `asked`, one about to be sent. */
    shown: (asked: AssistantMessagePart[] | undefined) => {
      const parts = asked ?? outgoing;
      const joins = parts !== undefined && transcript.running;

      const waiting: WaitingMessage[] = joins
        ? [
            ...transcript.waiting,
            { id: null, parts: withSender(parts), when: send.variables?.whenBusy ?? 'followUp' },
          ]
        : transcript.waiting;

      return {
        messages: parts && !joins ? [...transcript.messages, rowOf(parts)] : transcript.messages,
        waiting,
        busy: transcript.running || (parts !== undefined && !send.isError && !watchFailed),
      };
    },
  };
};
