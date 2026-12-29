import type { AssistantMessagePart } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { memberName } from 'erxes-ui';
import { useSession } from '~/modules/auth/session';
import { OUTGOING, type TranscriptMessage, type transcriptOf } from './transcriptRows';

type Transcript = Pick<ReturnType<typeof transcriptOf>, 'messages' | 'running'>;

/**
 * Sends the member's messages. `outgoing` is the one the conversation does not have yet: the server
 * takes it, and the watch brings it a moment later, so the chat shows it itself until then.
 */
export const useOutgoing = (transcript: Transcript, watchFailed: boolean) => {
  const { user } = useSession();

  const latest = transcript.messages.findLast(
    (row) => row.role === 'user' && row.postedBy === null,
  )?.key;

  const send = useMutation(
    orpc.assistant.send.mutationOptions({ onMutate: () => ({ after: latest }) }),
  );

  const arrived = send.context !== undefined && send.context.after !== latest;

  const rowOf = (parts: AssistantMessagePart[]): TranscriptMessage => ({
    role: 'user',
    key: OUTGOING,
    postedBy: null,
    // The server adds the sender as it takes the message.
    parts: [{ type: 'data-sender', data: { ...user, name: memberName(user) } }, ...parts],
  });

  const outgoing = arrived ? undefined : send.variables?.message.parts;

  return {
    send,
    /** The chat with the message on its way, or with `waiting`, one about to be sent. */
    shown: (waiting: AssistantMessagePart[] | undefined) => {
      const parts = waiting ?? outgoing;

      return {
        messages: parts ? [...transcript.messages, rowOf(parts)] : transcript.messages,
        busy: transcript.running || (parts !== undefined && !send.isError && !watchFailed),
      };
    },
  };
};
