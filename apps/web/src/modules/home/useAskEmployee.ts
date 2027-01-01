import { orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { ComposerMessage } from '~/modules/assistant/Composer';
import { withRecordLinks } from '~/modules/assistant/mentionSegments';
import type { Employee } from './useEmployees';

interface Ask {
  employee: Pick<Employee, 'id' | 'to'>;
  message: Pick<ComposerMessage, 'text' | 'mentions' | 'files'>;
}

/** Writes to an AI employee in the member's own chat with it, and opens that chat. */
export const useAskEmployee = () => {
  const navigate = useNavigate();

  return useMutation({
    mutationFn: async ({ employee, message: { text, mentions, files } }: Ask) => {
      const { id } = await orpc.chat.openDirect.call({ userIds: [employee.id] });

      return orpc.chatMessages.send.call({
        channelId: id,
        // Without words, a message says what it carries.
        body: withRecordLinks(text, mentions) || files.map(({ name }) => name).join(', '),
        fileIds: files.map((file) => file.id),
      });
    },
    onSuccess: (_message, { employee }) => void navigate(employee.to),
  });
};
