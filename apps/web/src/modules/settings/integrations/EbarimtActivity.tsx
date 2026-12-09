import type { EbarimtReceiptFilters } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconCalendarStats, IconReceiptTax } from '@tabler/icons-react';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  Button,
  Empty,
  IconTip,
  ListFilterEmpty,
  Spinner,
  Toggle,
  useListFilterParams,
} from 'erxes-ui';
import { parseAsBoolean, useQueryState } from 'nuqs';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { forwardPaging } from '~/lib/cursorList';
import { CoreListFilter } from '~/modules/views/CoreListFilter';
import { ViewBar } from '~/modules/views/ViewBar';
import { ReceiptRow } from '../payments/EbarimtReceipts';
import { ReceiptsByDay } from './EbarimtActivityDays';

const NoReceipts = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt' });

  return (
    <Empty>
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconReceiptTax />
        </Empty.Media>
        <Empty.Title>{t('no-receipts', 'No receipts here')}</Empty.Title>
        <Empty.Description>
          {t('no-receipts-description', 'Receipts appear as the plugins’ invoices are paid.')}
        </Empty.Description>
      </Empty.Header>
    </Empty>
  );
};

const useByDay = () => useQueryState('byDay', parseAsBoolean.withDefault(false));

/** Shows the receipts under the day each was made, with the day's count and totals. */
const ByDayToggle = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt' });
  const [byDay, setByDay] = useByDay();
  const label = t('by-day', 'Group by day');

  return (
    <IconTip label={label}>
      <Toggle
        aria-label={label}
        size="icon"
        pressed={byDay}
        onPressedChange={(pressed) => void setByDay(pressed || null)}
      >
        <IconCalendarStats />
      </Toggle>
    </IconTip>
  );
};

/** Bill types and states read as people call them. */
const useOptionLabel = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt' });

  return (path: string, value: string) => {
    if (path === 'subject.status') return t(`status.${value}`, value);

    if (path === 'subject.buyerType') return t(`buyer.${value}`, value);

    if (path === 'subject.kind') return t(`kind.${value}`, value);

    return value;
  };
};

/**
 * Every receipt eBarimt sent, newest first, 50 at a time, filtered the way erxes lists are (`F`,
 * saved views), in rows or under their days. A failed one can go again.
 */
export const EbarimtActivity = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt' });
  const [byDay] = useByDay();
  const optionLabel = useOptionLabel();
  const filters: EbarimtReceiptFilters = useListFilterParams();

  const receipts = useInfiniteQuery(
    orpc.ebarimt.receipts.infiniteOptions({
      input: (page) => ({ ...page, ...filters }),
      ...forwardPaging(50),
    }),
  );

  return (
    <div className="space-y-3">
      <ViewBar recordType="ebarimt_receipt" allLabel={t('all-receipts', 'All receipts')}>
        <CoreListFilter
          recordType="ebarimt_receipt"
          optionLabel={optionLabel}
          totalCount={receipts.data?.pages[0]?.totalCount}
        >
          <ByDayToggle />
        </CoreListFilter>
      </ViewBar>
      <QueryState
        query={receipts}
        isEmpty={({ pages }) => !pages[0]?.data.length}
        empty={
          <div className="relative min-h-48">
            <ListFilterEmpty records={t('records', 'receipts')} fallback={<NoReceipts />} />
          </div>
        }
      >
        {({ pages }) => {
          const rows = pages.flatMap((page) => page.data);

          return byDay ? (
            <ReceiptsByDay receipts={rows} filters={filters} />
          ) : (
            <ul className="divide-y rounded-lg border text-sm">
              {rows.map((receipt) => (
                <ReceiptRow key={receipt.id} receipt={receipt} withInvoice />
              ))}
            </ul>
          );
        }}
      </QueryState>
      {receipts.hasNextPage && (
        <Button
          variant="secondary"
          className="w-full"
          disabled={receipts.isFetchingNextPage}
          onClick={() => void receipts.fetchNextPage()}
        >
          {receipts.isFetchingNextPage ? <Spinner size="sm" /> : t('more', 'Show more')}
        </Button>
      )}
    </div>
  );
};
