import type { AssistantMessagePart } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { memberName } from 'erxes-ui';
import { useState } from 'react';
import { useSession } from '~/modules/auth/session';
import { sentIdOf } from './messageWords';
import { OUTGOING, type TranscriptMessage, type transcriptOf } from './transcriptRows';
import type { WaitingMessage } from './waitingMessages';

type Transcript = Pick<ReturnType<typeof transcriptOf>, 'messages' | 'running' | 'waiting'>;

/** Whether a chat holds a message its sender called `id`, read or waiting. */
const holds = ({ messages, waiting }: Transcript, id: string) =>
  [...messages.flatMap((row) => (row.role === 'user' ? [row] : [])), ...waiting].some(
    ({ parts }) => sentIdOf(parts) === id,
  );

/**
 * Sends the member's messages. `outgoing` is the one the conversation does not have yet: the server
 * takes it, and the watch brings it a moment later, so the chat shows it itself until then.
 */
export const useOutgoing = (transcript: Transcript, watchFailed: boolean) => {
  const { user } = useSession();
  const send = useMutation(orpc.assistant.send.mutationOptions());
  const message = send.variables?.message;
  /** The sent message that came in: it may leave again, taken back before the reply read it. */
  const [arrived, setArrived] = useState<string>();

  if (message?.id && message.id !== arrived && holds(transcript, message.id))
    setArrived(message.id);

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

  const outgoing = message && message.id !== arrived ? message.parts : undefined;

  return {
    send,
    /** The chat with the message on its way, or with `asked`, one about to be sent. */
    shown: (asked: AssistantMessagePart[] | undefined) => {
      const parts = asked ?? outgoing;
      const joins = parts !== undefined && transcript.running;

      const waiting: WaitingMessage[] = joins
        ? [
            ...transcript.waiting,
            {
              id: null,
              parts: [...withSender(parts), { type: 'data-id', data: { id: message?.id } }],
              when: send.variables?.whenBusy ?? 'followUp',
            },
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
