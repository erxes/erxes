import type { EbarimtReceipt, Invoice } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconReceiptTax } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  RelativeDateDisplay,
  Spinner,
  useConfirm,
  useMoney,
  useToast,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { useCan } from '~/modules/auth/session';
import { EbarimtReceiptDetail, STATUS_BADGE } from './EbarimtReceiptDetail';
import { MarkIssued } from './MarkIssuedDialog';

/** What a send does once asked: say so and refresh the receipts, or show why it could not. */
const useSent = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt' });
  const { toast } = useToast();
  const client = useQueryClient();

  return {
    onSuccess: () => {
      toast({ title: t('queued', 'Sending the receipt again') });
      void client.invalidateQueries({ queryKey: orpc.ebarimt.receipts.key() });
      void client.invalidateQueries({ queryKey: orpc.integrations.list.key() });
    },
    onError: (error: unknown) =>
      toast({
        variant: 'destructive',
        title: t('send-failed', 'Could not send'),
        description: messageOf(error),
      }),
  };
};

const SendButton = ({ pending, onClick }: { pending: boolean; onClick: () => void }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt' });

  return (
    <Button size="sm" variant="secondary" disabled={pending} onClick={onClick}>
      {pending ? <Spinner size="sm" /> : t('send-again', 'Send again')}
    </Button>
  );
};

const SendAgain = ({ invoiceId }: { invoiceId: string }) => {
  const sync = useMutation(orpc.ebarimt.sync.mutationOptions(useSent()));

  return <SendButton pending={sync.isPending} onClick={() => sync.mutate({ invoiceId })} />;
};

/** Sends an unconfirmed receipt again, once staff confirm the eBarimt portal has no bill for it. */
const SendUnconfirmed = ({ id }: { id: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt' });
  const { confirm } = useConfirm();
  const send = useMutation(orpc.ebarimt.sendAgain.mutationOptions(useSent()));

  const ask = () =>
    void confirm({
      message: t(
        'unconfirmed-confirm',
        'Send it again only if the eBarimt portal shows no bill for this sale. Otherwise the sale is billed twice.',
      ),
      options: { okLabel: t('send-again', 'Send again') },
    }).then(() => send.mutate({ id }));

  return <SendButton pending={send.isPending} onClick={ask} />;
};

/** Why an unconfirmed receipt waits, and what to do about it. */
const Unconfirmed = ({ id, canSend }: { id: string; canSend: boolean }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt' });

  return (
    <div className="flex items-start gap-2">
      <p className="text-xs text-warning-text">
        {t(
          'unconfirmed-help',
          'PosAPI may have issued this receipt without confirming it, so nothing more is sent for this sale. Check the eBarimt portal: if it shows the bill, record it as already issued; if not, send it again.',
        )}
      </p>
      {canSend && (
        <span className="ml-auto flex shrink-0 gap-2">
          <MarkIssued id={id} />
          <SendUnconfirmed id={id} />
        </span>
      )}
    </div>
  );
};

/**
 * One receipt: its state, amount, buyer and bill. `withInvoice` (a list
 * across invoices) adds whose invoice it is, and Send again when it failed.
 * An unconfirmed one in force says what to check and can be sent again.
 */
export const ReceiptRow = ({
  receipt,
  withInvoice = false,
}: {
  receipt: EbarimtReceipt;
  withInvoice?: boolean;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt' });
  const money = useMoney();
  // Seeing receipts (ebarimt.view) doesn't send them; payments.manage does.
  const canSend = useCan()('payments.manage');
  const what = receipt.kind === 'return' ? t('returned', 'Return') : t('issued', 'Receipt');
  const [open, setOpen] = useState(false);

  return (
    <li className="space-y-1 p-2">
      {open && <EbarimtReceiptDetail id={receipt.id} onOpenChange={setOpen} />}
      <div className="relative -m-1 flex items-center gap-2 rounded p-1 hover:bg-muted/50">
        <button
          type="button"
          aria-label={t('detail.open', 'Show the receipt')}
          className="absolute inset-0 cursor-pointer rounded"
          onClick={() => setOpen(true)}
        />
        <Badge variant={STATUS_BADGE[receipt.status]}>
          {t(`status.${receipt.status}`, receipt.status)}
        </Badge>
        <span className={receipt.inactiveAt ? 'text-muted-foreground line-through' : ''}>
          {what} {money(receipt.totalAmount, receipt.currency)}
        </span>
        {withInvoice && (
          <span className="truncate text-xs text-muted-foreground">
            {receipt.source} · {receipt.referenceType}{' '}
            {receipt.referenceNumber ?? receipt.referenceId}
          </span>
        )}
        <span className="truncate text-muted-foreground">
          {receipt.customerName ?? receipt.customerTin ?? receipt.consumerNo ?? ''}
        </span>
        <span className="ml-auto text-xs text-muted-foreground">
          <RelativeDateDisplay value={receipt.createdAt} render={<span />}>
            <RelativeDateDisplay.Value value={receipt.createdAt} />
          </RelativeDateDisplay>
        </span>
      </div>
      {receipt.status === 'success' && receipt.kind === 'put' && (
        <p className="text-xs text-muted-foreground">
          {t('bill', 'Bill {{billId}}', { billId: receipt.billId ?? '—' })}
        </p>
      )}
      {receipt.status === 'unconfirmed' && !receipt.inactiveAt && (
        <Unconfirmed id={receipt.id} canSend={canSend} />
      )}
      {receipt.error && <p className="text-xs text-destructive-text">{receipt.error}</p>}
      {withInvoice &&
        canSend &&
        receipt.status === 'failed' &&
        !receipt.recorded &&
        receipt.invoiceId !== null && <SendAgain invoiceId={receipt.invoiceId} />}
    </li>
  );
};

/** The invoice's eBarimt receipts, newest first; a failed latest one can go again. */
export const EbarimtReceipts = ({ invoice }: { invoice: Invoice }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt' });

  const receipts = useQuery(
    orpc.ebarimt.receipts.queryOptions({ input: { invoiceId: invoice.id, limit: 20 } }),
  );

  return (
    <QueryState
      query={receipts}
      isEmpty={({ data }) => !data.length && invoice.taxReceipt}
      empty={null}
      loading={null}
    >
      {({ data }) => (
        <div className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-medium">
            <IconReceiptTax className="size-4" />
            {t('title', 'eBarimt')}
            {data[0]?.status === 'failed' && (
              <span className="ml-auto">
                <SendAgain invoiceId={invoice.id} />
              </span>
            )}
          </h3>
          {!invoice.taxReceipt && (
            <p className="text-sm text-muted-foreground">
              {t('no-receipt', 'This invoice gets no eBarimt receipt.')}
            </p>
          )}
          <ul className="divide-y rounded-lg border text-sm">
            {data.map((receipt) => (
              <ReceiptRow key={receipt.id} receipt={receipt} />
            ))}
          </ul>
        </div>
      )}
    </QueryState>
  );
};
