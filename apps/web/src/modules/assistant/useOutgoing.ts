import type { AssistantMessagePart } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { memberName } from 'erxes-ui';
import { useState } from 'react';
import { useSession } from '~/modules/auth/session';
import { userText } from './messageWords';
import { OUTGOING, type TranscriptMessage, type transcriptOf } from './transcriptRows';
import { isBy, type WaitingMessage, waitingKey } from './waitingMessages';

type Transcript = Pick<ReturnType<typeof transcriptOf>, 'messages' | 'running' | 'waiting'>;

/** The members' messages a chat holds, those that wait too. */
const heldIn = ({ messages, waiting }: Transcript) => [
  ...messages.flatMap((row) =>
    row.role === 'user' && row.postedBy === null ? [{ id: row.key, parts: row.parts }] : [],
  ),
  ...waiting.flatMap(({ id, parts }) => (id === null ? [] : [{ id: waitingKey(id), parts }])),
];

/**
 * Sends the member's messages. `outgoing` is the one the conversation does not have yet: the server
 * takes it, and the watch brings it a moment later, so the chat shows it itself until then.
 */
export const useOutgoing = (transcript: Transcript, watchFailed: boolean) => {
  const { user } = useSession();
  /**
   * The send whose message came in, and what the chat calls it. It is found once: the message may
   * leave again, taken back before the reply read it, and a later one may say the same.
   */
  const [settled, setSettled] = useState<{ at: number; id: string } | null>(null);

  const held = heldIn(transcript);

  const send = useMutation(
    orpc.assistant.send.mutationOptions({
      onMutate: () => ({ before: new Set(held.map(({ id }) => id)) }),
    }),
  );

  const { context } = send;
  const words = send.variables && userText(send.variables.message.parts);

  const isIn = settled?.at === send.submittedAt;

  // Another message may come in, or leave, while this one is on its way.
  const came =
    context && !isIn
      ? held.filter(({ id, parts }) => !context.before.has(id) && isBy(user.id, parts))
      : [];

  const arrived =
    came.find(({ parts }) => userText(parts) === words) ?? (send.isSuccess ? came[0] : undefined);

  if (arrived) setSettled({ at: send.submittedAt, id: arrived.id });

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

  const outgoing = arrived || isIn ? undefined : send.variables?.message.parts;

  return {
    send,
    /** What the chat calls the message sent last, once it came in. */
    arrivedAs: isIn ? settled.id : undefined,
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
