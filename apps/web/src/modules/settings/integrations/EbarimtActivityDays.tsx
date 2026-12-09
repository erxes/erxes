import type {
  EbarimtReceipt,
  EbarimtReceiptDay,
  EbarimtReceiptFilters,
} from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useFormat, useMoney } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { zonedDay } from '~/lib/timeZones';
import { useSession } from '~/modules/auth/session';
import { ReceiptRow } from '../payments/EbarimtReceipts';

/** The days the totals are asked for at most, as the API takes them. */
const MAX_DAYS = 62;

/** The loaded receipts by the day they were made, in the organisation's time zone, newest first. */
const byDay = (receipts: EbarimtReceipt[], timeZone: string) => {
  const days = new Map<string, EbarimtReceipt[]>();

  for (const receipt of receipts) {
    const day = zonedDay(receipt.createdAt, timeZone);
    const rows = days.get(day);

    if (rows) rows.push(receipt);
    else days.set(day, [receipt]);
  }

  return [...days.entries()];
};

/** A day's heading: the date, how many receipts the filters find that day and what they came to. */
const DayHeading = ({
  day,
  total,
  failed,
}: {
  day: string;
  total: EbarimtReceiptDay | undefined;
  failed: boolean;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt' });
  const fmt = useFormat();
  const money = useMoney();

  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b bg-muted/50 px-2 py-1.5 text-xs">
      <span className="text-sm font-medium">{fmt.date(day)}</span>
      {total !== undefined && (
        <span className="text-muted-foreground">
          {t('day-total', '{{count}} receipts · {{amount}} · VAT {{vat}} · city tax {{ctax}}', {
            count: total.count,
            amount: money(total.totalAmount, 'MNT'),
            vat: money(total.totalVat, 'MNT'),
            ctax: money(total.totalCityTax, 'MNT'),
          })}
        </span>
      )}
      {failed && (
        <span className="text-destructive-text">
          {t('day-total-failed', 'Could not count the day')}
        </span>
      )}
    </div>
  );
};

/**
 * The loaded receipts under the day each was made, each day with its count and what its issued
 * receipts came to: all of that day's the filters find, loaded or not.
 */
export const ReceiptsByDay = ({
  receipts,
  filters,
}: {
  receipts: EbarimtReceipt[];
  filters: EbarimtReceiptFilters;
}) => {
  const { timezone } = useSession().organization;
  const groups = byDay(receipts, timezone);
  const days = groups.map(([day]) => day).slice(0, MAX_DAYS);

  const totals = useQuery({
    ...orpc.ebarimt.receiptDays.queryOptions({ input: { ...filters, days } }),
    enabled: days.length > 0,
    // A page that brings a new day keeps the shown totals while they are counted again.
    placeholderData: keepPreviousData,
  });

  const totalOf = new Map(totals.data?.data.map((total) => [total.day, total]));

  return (
    <div className="space-y-3">
      {groups.map(([day, rows]) => (
        <section key={day} className="overflow-hidden rounded-lg border text-sm">
          <DayHeading day={day} total={totalOf.get(day)} failed={totals.isError} />
          <ul className="divide-y">
            {rows.map((receipt) => (
              <ReceiptRow key={receipt.id} receipt={receipt} withInvoice />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
};
