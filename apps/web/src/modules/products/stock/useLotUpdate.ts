import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from 'erxes-ui';

/**
 * `stockLots.update`: a lot's dates or its hold. Lots, moves and stock read again after it, since
 * a hold or a new expiry changes what is for sale; a refusal shows as a toast titled `failed`.
 */
export const useLotUpdate = ({ failed, onDone }: { failed: string; onDone?: () => void }) => {
  const { toast } = useToast();
  const client = useQueryClient();

  return useMutation(
    orpc.stockLots.update.mutationOptions({
      onSuccess: () => {
        void client.invalidateQueries({ queryKey: orpc.stockLots.key() });
        void client.invalidateQueries({ queryKey: orpc.stockMoves.key() });
        void client.invalidateQueries({ queryKey: orpc.productInventories.key() });
        onDone?.();
      },
      onError: (error) =>
        toast({ variant: 'destructive', title: failed, description: messageOf(error) }),
    }),
  );
};
