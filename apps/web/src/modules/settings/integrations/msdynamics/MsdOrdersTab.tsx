import { type MsdOrder, MsdOrderStatus } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Empty,
  RelativeDateDisplay,
  Spinner,
  ToggleGroup,
  useConfirm,
  useMoney,
  useToast,
} from 'erxes-ui';
import { parseAsStringLiteral, useQueryState } from 'nuqs';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { forwardPaging } from '~/lib/cursorList';

const STATUS_BADGE = {
  pending: 'secondary',
  success: 'success',
  failed: 'destructive',
} as const satisfies Record<MsdOrder['status'], string>;

/** Send again; an order that may already be there goes only once someone says it isn't. */
const Resend = ({ invoiceId, mayExist }: { invoiceId: string; mayExist: boolean }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.msdynamics' });
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const client = useQueryClient();

  const resend = useMutation(
    orpc.msdynamics.resendOrder.mutationOptions({
      onSuccess: () => {
        toast({ title: t('resent', 'Sending again') });

        return client.invalidateQueries({ queryKey: orpc.msdynamics.orders.key() });
      },
      onError: (error) =>
        toast({
          variant: 'destructive',
          title: t('resend-failed', 'Could not send again'),
          description: messageOf(error),
        }),
    }),
  );

  return (
    <Button
      size="sm"
      variant="outline"
      disabled={resend.isPending}
      onClick={() =>
        mayExist
          ? void confirm({
              message: t(
                'resend-confirm',
                'Send it again? Do this only after looking in Microsoft Dynamics: if the order is there, this makes a second one.',
              ),
            }).then(() => resend.mutate({ invoiceId, confirmed: true }))
          : resend.mutate({ invoiceId })
      }
    >
      {resend.isPending ? (
        <Spinner size="sm" />
      ) : mayExist ? (
        t('resend-confirmed', 'Not in MSD, send again')
      ) : (
        t('resend', 'Send again')
      )}
    </Button>
  );
};

const OrderRow = ({ order }: { order: MsdOrder }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.msdynamics' });
  const money = useMoney();

  return (
    <li className="space-y-1 p-2">
      <div className="flex items-center gap-2">
        <Badge variant={STATUS_BADGE[order.status]}>
          {t(`status.${order.status}`, order.status)}
        </Badge>
        <span>{money(order.amount, order.currency)}</span>
        <span className="truncate text-xs text-muted-foreground">
          {order.referenceType} {order.referenceId}
        </span>
        {order.orderNo && (
          <span className="font-mono text-xs">
            {t('order-no', 'MSD {{no}}', { no: order.orderNo })}
          </span>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          <RelativeDateDisplay value={order.createdAt} render={<span />}>
            <RelativeDateDisplay.Value value={order.createdAt} />
          </RelativeDateDisplay>
        </span>
        {order.status === 'failed' && !order.orderNo && (
          <Resend invoiceId={order.invoiceId} mayExist={order.mayExist} />
        )}
      </div>
      {order.error && <p className="text-xs text-destructive">{order.error}</p>}
    </li>
  );
};

/** 3.x's Check Orders: the sales orders paid invoices became, by state; a failed one can go again. */
export const MsdOrdersTab = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.msdynamics' });
  const [status, setStatus] = useQueryState('status', parseAsStringLiteral(MsdOrderStatus.options));

  const orders = useInfiniteQuery(
    orpc.msdynamics.orders.infiniteOptions({
      input: (page) => ({ ...page, ...(status && { status }) }),
      ...forwardPaging(30),
    }),
  );

  return (
    <div className="space-y-3">
      <ToggleGroup
        variant="outline"
        size="sm"
        aria-label={t('orders-filter', 'Orders by state')}
        value={[status ?? 'all']}
        onValueChange={([next]) =>
          void setStatus(MsdOrderStatus.options.find((item) => item === next) ?? null)
        }
      >
        <ToggleGroup.Item value="all">{t('all', 'All')}</ToggleGroup.Item>
        {MsdOrderStatus.options.map((item) => (
          <ToggleGroup.Item key={item} value={item}>
            {t(`status.${item}`, item)}
          </ToggleGroup.Item>
        ))}
      </ToggleGroup>
      <QueryState
        query={orders}
        isEmpty={({ pages }) => !pages[0]?.data.length}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('no-orders', 'No orders here')}</Empty.Title>
              <Empty.Description>
                {t('no-orders-description', 'Orders appear as invoices are paid.')}
              </Empty.Description>
            </Empty.Header>
          </Empty>
        }
      >
        {({ pages }) => (
          <ul className="divide-y rounded-lg border text-sm">
            {pages
              .flatMap((page) => page.data)
              .map((order) => (
                <OrderRow key={order.id} order={order} />
              ))}
          </ul>
        )}
      </QueryState>
      {orders.hasNextPage && (
        <Button
          variant="secondary"
          className="w-full"
          disabled={orders.isFetchingNextPage}
          onClick={() => void orders.fetchNextPage()}
        >
          {orders.isFetchingNextPage ? <Spinner size="sm" /> : t('more', 'Show more')}
        </Button>
      )}
    </div>
  );
};
