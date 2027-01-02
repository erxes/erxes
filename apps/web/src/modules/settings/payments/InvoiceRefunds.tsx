import type { Invoice, Refund } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, RelativeDateDisplay, useMoney, useToast } from 'erxes-ui';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { useCan } from '~/modules/auth/session';
import { REFUND_BADGE } from './invoiceStatus';

const PENDING_POLL_MS = 30_000;

/** How a refund ended that the gateway never answered for, as its own dashboard shows it. */
const SettleRefund = ({ refund, onSettled }: { refund: Refund; onSettled: () => void }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments' });
  const { toast } = useToast();
  const client = useQueryClient();

  const settle = useMutation(
    orpc.payments.settleRefund.mutationOptions({
      onSuccess: () => {
        void client.invalidateQueries({ queryKey: orpc.payments.key() });
        // What is left to refund changed: the open invoice no longer shows it.
        onSettled();
      },
      onError: (error) =>
        toast({
          variant: 'destructive',
          title: t('settle-failed', 'Could not settle the refund'),
          description: messageOf(error),
        }),
    }),
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="w-full text-xs text-muted-foreground">
        {t('settle-hint', 'The gateway gave no clear answer. How does its dashboard show it?')}
      </p>
      <Button
        size="sm"
        variant="outline"
        disabled={settle.isPending}
        onClick={() => settle.mutate({ id: refund.id, status: 'succeeded' })}
      >
        {t('settle-succeeded', 'Paid back')}
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={settle.isPending}
        onClick={() => settle.mutate({ id: refund.id, status: 'failed' })}
      >
        {t('settle-not-refunded', 'Not paid back')}
      </Button>
    </div>
  );
};

/** What was paid back of an invoice, and what the gateway hasn't answered for. */
export const InvoiceRefunds = ({
  invoice,
  onSettled,
}: {
  invoice: Invoice;
  onSettled: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments' });
  const can = useCan();
  const money = useMoney();
  const client = useQueryClient();

  const refunds = useQuery({
    ...orpc.payments.refunds.queryOptions({ input: { id: invoice.id } }),
    // A pending refund may end in the background: look again until none is left.
    refetchInterval: (query) =>
      query.state.data?.data.some((item) => item.status === 'pending') ? PENDING_POLL_MS : false,
  });

  // A pending refund ended in the background: what is left to refund changed, as on settling.
  const pending = refunds.data?.data.filter((item) => item.status === 'pending').length ?? 0;
  const pendingBefore = useRef(pending);

  useEffect(() => {
    if (pending < pendingBefore.current) {
      void client.invalidateQueries({ queryKey: orpc.payments.key() });
      onSettled();
    }

    pendingBefore.current = pending;
  }, [pending, client, onSettled]);

  return (
    <QueryState query={refunds} isEmpty={({ data }) => !data.length}>
      {({ data }) => (
        <ul className="divide-y rounded-lg border text-sm">
          {data.map((item) => (
            <li key={item.id} className="space-y-2 p-2">
              <div className="flex items-center gap-2">
                <Badge variant={REFUND_BADGE[item.status]}>
                  {t(`refund-status.${item.status}`, item.status)}
                </Badge>
                <span className="font-medium">{money(item.amount, invoice.currency)}</span>
                {item.pointsAmount !== null && (
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {t('refund-points', '+ {{amount}} in points', {
                      amount: money(item.pointsAmount, invoice.currency),
                    })}
                  </span>
                )}
                <span className="truncate text-muted-foreground">{item.error ?? item.reason}</span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {item.method === 'manual' ? t('manual', 'manual') : t('via-gateway', 'gateway')} ·{' '}
                  <RelativeDateDisplay value={item.createdAt} render={<span />}>
                    <RelativeDateDisplay.Value value={item.createdAt} />
                  </RelativeDateDisplay>
                </span>
              </div>
              {item.status === 'pending' && !item.gatewayRefundId && can('payments.refund') && (
                <SettleRefund refund={item} onSettled={onSettled} />
              )}
            </li>
          ))}
        </ul>
      )}
    </QueryState>
  );
};
