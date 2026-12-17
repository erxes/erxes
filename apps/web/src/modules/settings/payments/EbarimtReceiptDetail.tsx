import type { EbarimtReceipt, EbarimtReceiptDetail as Detail } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconPrinter } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Badge, Button, Dialog, printHtml, Spinner, useFormat, useMoney, useToast } from 'erxes-ui';
import QRCode from 'qrcode';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { useCan } from '~/modules/auth/session';

export const STATUS_BADGE = {
  pending: 'secondary',
  success: 'success',
  failed: 'destructive',
  unconfirmed: 'warning',
} as const satisfies Record<EbarimtReceipt['status'], string>;

const useLabels = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt' });
  const money = useMoney();

  return {
    t,
    title: (receipt: EbarimtReceipt) =>
      `${receipt.kind === 'return' ? t('returned', 'Return') : t('issued', 'Receipt')} ${money(receipt.totalAmount, receipt.currency)}`,
    status: (receipt: EbarimtReceipt) => (
      <Badge variant={STATUS_BADGE[receipt.status]}>
        {t(`status.${receipt.status}`, receipt.status)}
      </Badge>
    ),
  };
};

/** A key per item from what it says; a repeat gets a counter, as two equal lines can be. */
const keyed = <T,>(items: T[], keyOf: (item: T) => string) => {
  const seen = new Map<string, number>();

  return items.map((item) => {
    const base = keyOf(item);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);

    return { item, key: count ? `${base}#${count}` : base };
  });
};

/** A label and its value; nothing when there is no value. */
const Fact = ({ label, children }: { label: string; children: ReactNode }) =>
  children === null || children === undefined || children === '' ? null : (
    <div className="grid grid-cols-3 gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="col-span-2 break-all">{children}</dd>
    </div>
  );

const QrCode = ({ text }: { text: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt.detail' });

  const image = useQuery({
    queryKey: ['ebarimt-qr', text],
    queryFn: () => QRCode.toDataURL(text, { margin: 1, width: 144 }),
    staleTime: Infinity,
  });

  return image.data ? (
    <img
      src={image.data}
      alt={t('qr', 'The receipt’s QR code')}
      className="size-36 rounded border"
    />
  ) : null;
};

const Facts = ({ receipt }: { receipt: Detail }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt' });
  const fmt = useFormat();
  const money = useMoney();
  const amount = (value: number) => money(value, receipt.currency);

  return (
    <dl className="flex-1 space-y-1.5 text-sm">
      <Fact label={t('bill-id', 'Bill number (ДДТД)')}>{receipt.billId}</Fact>
      <Fact label={t('bill-date', 'Date issued')}>{receipt.billDate}</Fact>
      <Fact label={t('detail.buyer', 'Buyer')}>
        {t(`buyer.${receipt.buyerType}`, receipt.buyerType)}
      </Fact>
      <Fact label={t('detail.company', 'Company')}>
        {receipt.customerTin &&
          [receipt.customerName, receipt.customerTin].filter(Boolean).join(' · ')}
      </Fact>
      <Fact label={t('detail.consumer', 'Consumer number')}>{receipt.consumerNo}</Fact>
      <Fact label={t('detail.amount', 'Amount')}>{amount(receipt.totalAmount)}</Fact>
      <Fact label={t('detail.vat', 'VAT')}>{amount(receipt.totalVat)}</Fact>
      <Fact label={t('detail.city-tax', 'City tax')}>{amount(receipt.totalCityTax)}</Fact>
      <Fact label={t('detail.config', 'Config')}>{receipt.configName}</Fact>
      <Fact label={t('detail.sent-by', 'Sent by')}>
        {receipt.recorded
          ? t('detail.sent-by-plugin', '{{plugin}}, to its own PosAPI', { plugin: receipt.source })
          : t('detail.sent-by-core', 'eBarimt integration')}
      </Fact>
      <Fact label={t('detail.created', 'Created')}>{fmt.dateTime(receipt.createdAt)}</Fact>
      <Fact label={t('detail.inactive', 'Returned or replaced')}>
        {receipt.inactiveAt && fmt.dateTime(receipt.inactiveAt)}
      </Fact>
    </dl>
  );
};

const Lines = ({ receipt }: { receipt: Detail }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt.detail' });
  const money = useMoney();
  const amount = (value: number) => money(value, receipt.currency);

  if (!receipt.lines.length) return null;

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">{t('lines', 'Lines')}</h3>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="p-2 text-left font-medium">{t('line', 'Item')}</th>
              <th className="p-2 text-right font-medium">{t('qty', 'Qty')}</th>
              <th className="p-2 text-right font-medium">{t('unit-price', 'Unit price')}</th>
              <th className="p-2 text-right font-medium">{t('vat', 'VAT')}</th>
              <th className="p-2 text-right font-medium">{t('total', 'Total')}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {keyed(receipt.lines, (line) => `${line.name}:${line.barCode}:${line.qty}`).map(
              ({ item: line, key }) => (
                <tr key={key}>
                  <td className="p-2">
                    {line.name}
                    {line.barCode && (
                      <span className="block text-xs text-muted-foreground">{line.barCode}</span>
                    )}
                  </td>
                  <td className="p-2 text-right whitespace-nowrap">
                    {line.qty} {line.measureUnit}
                  </td>
                  <td className="p-2 text-right whitespace-nowrap">{amount(line.unitPrice)}</td>
                  <td className="p-2 text-right whitespace-nowrap">{amount(line.totalVat)}</td>
                  <td className="p-2 text-right whitespace-nowrap">{amount(line.totalAmount)}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};

const Payments = ({ receipt }: { receipt: Detail }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt.detail' });
  const money = useMoney();

  if (!receipt.payments.length) return null;

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">{t('payments', 'Payments')}</h3>
      <ul className="divide-y rounded-lg border text-sm">
        {keyed(receipt.payments, (payment) => payment.code).map(({ item: payment, key }) => (
          <li key={key} className="flex justify-between p-2">
            <span>{t(`payment.${payment.code}`, payment.code)}</span>
            <span>{money(payment.paidAmount, receipt.currency)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** The receipt it returned or replaced, and those that returned or replaced it. */
const Linked = ({ receipt, onOpen }: { receipt: Detail; onOpen: (id: string) => void }) => {
  const { t, title, status } = useLabels();
  const fmt = useFormat();

  if (!receipt.linked.length) return null;

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">{t('detail.linked', 'Linked receipts')}</h3>
      <ul className="divide-y rounded-lg border text-sm">
        {receipt.linked.map((other) => (
          <li key={other.id}>
            <button
              type="button"
              className="flex w-full items-center gap-2 p-2 text-left hover:bg-muted/50"
              onClick={() => onOpen(other.id)}
            >
              {status(other)}
              <span className={other.inactiveAt ? 'text-muted-foreground line-through' : ''}>
                {title(other)}
              </span>
              <span className="ml-auto text-xs text-muted-foreground">
                {fmt.dateTime(other.createdAt)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};

const PrintButton = ({ id }: { id: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt.detail' });
  const { toast } = useToast();

  const print = useMutation(
    orpc.ebarimt.printReceipt.mutationOptions({
      onSuccess: (printed) => void printHtml(printed.html),
      onError: (error) => toast({ variant: 'destructive', title: messageOf(error) }),
    }),
  );

  return (
    <Button variant="outline" disabled={print.isPending} onClick={() => print.mutate({ id })}>
      {print.isPending ? <Spinner size="sm" /> : <IconPrinter />}
      {t('print', 'Print')}
    </Button>
  );
};

const Body = ({ receipt, onOpen }: { receipt: Detail; onOpen: (id: string) => void }) => {
  const { title, status } = useLabels();
  // Printing is payments.manage, as the API asks.
  const canPrint = useCan()('payments.manage');
  const printable = receipt.kind === 'put' && receipt.status === 'success' && !receipt.inactiveAt;
  const record = `${receipt.source} · ${receipt.referenceType} ${receipt.referenceNumber ?? receipt.referenceId}`;

  return (
    <>
      <Dialog.HeaderCombined title={title(receipt)} description={record} />
      <div className="-mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {status(receipt)}
        <span className="break-all">{record}</span>
      </div>
      {receipt.error && <p className="text-sm text-destructive-text">{receipt.error}</p>}
      <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-start">
        <Facts receipt={receipt} />
        {receipt.qrData && <QrCode text={receipt.qrData} />}
      </div>
      <Lines receipt={receipt} />
      <Payments receipt={receipt} />
      <Linked receipt={receipt} onOpen={onOpen} />
      {canPrint && printable && (
        <Dialog.Footer>
          <PrintButton id={receipt.id} />
        </Dialog.Footer>
      )}
    </>
  );
};

/**
 * One receipt in full, as eBarimt got it: its bill, buyer, totals, lines and payments, its QR
 * code, and the receipts it returned or replaced or that returned or replaced it.
 */
export const EbarimtReceiptDetail = ({
  id,
  onOpenChange,
}: {
  id: string;
  onOpenChange: (open: boolean) => void;
}) => {
  const [shown, setShown] = useState(id);
  const receipt = useQuery(orpc.ebarimt.receipt.queryOptions({ input: { id: shown } }));

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <Dialog.Content className="max-h-lightbox max-w-2xl overflow-y-auto">
        <QueryState query={receipt}>
          {(data) => <Body receipt={data} onOpen={setShown} />}
        </QueryState>
      </Dialog.Content>
    </Dialog>
  );
};
