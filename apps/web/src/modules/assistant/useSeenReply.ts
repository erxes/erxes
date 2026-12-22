import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from 'erxes-ui';
import { useEffect } from 'react';

const displayed = new Set<{ id: string; answer: number }>();
const focused = () => document.visibilityState === 'visible' && document.hasFocus();

/** An inbox refresh can race the acknowledgement when a thread opens. */
export const readingReply = (threadId: string | null, answer: unknown) =>
  focused() &&
  typeof answer === 'number' &&
  [...displayed].some((item) => item.id === threadId && item.answer >= answer);

/** A hidden tab can keep streaming. Only acknowledge the reply when the member sees it. */
export const useSeenReply = (id: string | null, answer: number | undefined) => {
  const client = useQueryClient();
  const { toast } = useToast();

  const { mutate } = useMutation(
    orpc.assistant.seenReply.mutationOptions({
      retry: 2,
      retryDelay: (attempt) => 500 * (attempt + 1),
      onSuccess: () => client.invalidateQueries({ queryKey: orpc.notifications.key() }),
      onError: (error: Error) => toast({ variant: 'destructive', title: messageOf(error) }),
    }),
  );

  useEffect(() => {
    if (!id || !answer) return;
    const item = { id, answer };
    displayed.add(item);
    let sent = false;

    const seen = () => {
      if (sent || !focused()) return;
      sent = true;
      mutate(item, {
        onError: () => {
          sent = false;
        },
      });
    };

    seen();
    window.addEventListener('focus', seen);
    document.addEventListener('visibilitychange', seen);

    return () => {
      displayed.delete(item);
      window.removeEventListener('focus', seen);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [id, answer, mutate]);
};
