import type { StockLot } from '@erxes/core-contract';
import { IconCalendarDue, IconHandStop, IconStack2 } from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Combobox,
  Command,
  Empty,
  Filter,
  PageContainer,
  PageHeader,
  PageSubHeader,
  useToast,
} from 'erxes-ui';
import { useState } from 'react';
import { CursorRecordTable } from '~/components/CursorRecordTable';
import { EmptyList } from '~/components/EmptyList';
import { OptionFilter, type OptionFilterProps } from '~/components/OptionFilter';
import { paths } from '~/lib/paths';
import { useCanManageProducts } from '../useProducts';
import { useStockT } from './i18n';
import { LotDatesDialog } from './LotDatesDialog';
import { LotHistorySheet } from './LotHistorySheet';
import { LotHoldDialog } from './LotHoldDialog';
import { LotRowsContext, useLotsColumns, useProductNames } from './lotsColumns';
import { useLotUpdate } from './useLotUpdate';
import { EXPIRING_DAYS, useLots } from './useLots';

/** The expiry and stock filters, in the member's language. */
const useOptionFilters = (): OptionFilterProps[] => {
  const t = useStockT();

  return [
    {
      filterKey: 'expiring',
      label: t('lots.expiring'),
      icon: IconCalendarDue,
      options: EXPIRING_DAYS.map((days) => ({
        value: String(days),
        label: t('lots.within', { count: days }),
      })),
    },
    {
      filterKey: 'inStock',
      label: t('lots.stock'),
      icon: IconStack2,
      options: [{ value: 'true', label: t('lots.in-stock-only') }],
    },
    {
      filterKey: 'held',
      label: t('lots.hold'),
      icon: IconHandStop,
      options: [{ value: 'true', label: t('lots.held-only') }],
    },
  ];
};

/** Search by number, lots that expire within some days, and only those in stock. */
const LotsFilter = () => {
  const t = useStockT();
  const options = useOptionFilters();

  return (
    <PageSubHeader>
      <Filter id="stock-lots">
        <Filter.Bar>
          <Filter.Popover>
            <Filter.Trigger />
            <Combobox.Content>
              <Filter.View>
                <Command>
                  <Filter.CommandInput placeholder={t('lots.filter')} variant="secondary" />
                  <Command.List>
                    <Filter.SearchValueTrigger />
                    {options.map((option) => (
                      <OptionFilter.Item key={option.filterKey} {...option} />
                    ))}
                  </Command.List>
                </Command>
              </Filter.View>
              {options.map((option) => (
                <OptionFilter.View key={option.filterKey} {...option} />
              ))}
            </Combobox.Content>
          </Filter.Popover>
          <Filter.Dialog>
            <Filter.View filterKey="searchValue" inDialog>
              <Filter.DialogStringView filterKey="searchValue" />
            </Filter.View>
          </Filter.Dialog>
          <Filter.SearchValueBarItem />
          {options.map((option) => (
            <OptionFilter.Bar key={option.filterKey} {...option} />
          ))}
        </Filter.Bar>
      </Filter>
    </PageSubHeader>
  );
};

const NoLots = () => {
  const t = useStockT();

  return (
    <Empty className="absolute inset-x-0 top-1/4">
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconStack2 />
        </Empty.Media>
        <Empty.Title>{t('lots.empty-title')}</Empty.Title>
        <Empty.Description>{t('lots.empty-description')}</Empty.Description>
      </Empty.Header>
    </Empty>
  );
};

/** Takes a lot off hold, saying so once it is for sale again. */
const useReleaseLot = () => {
  const t = useStockT();
  const { toast } = useToast();
  const { mutate } = useLotUpdate({ failed: t('lots.hold-failed') });

  return (lot: StockLot) =>
    mutate(
      { id: lot.id, holdReason: null },
      { onSuccess: () => toast({ title: t('lots.released', { number: lot.number }) }) },
    );
};

/**
 * Products › Lots: every lot and serial number with its product, expiry, stock and hold, newest
 * first; a lot's number opens its history. Members who manage products fix a lot's dates and put
 * it on hold (a recall, a quality check) or release it.
 */
export const LotsPage = () => {
  const t = useStockT();
  const manage = useCanManageProducts();
  const { cursor, filtered } = useLots();
  const [editing, setEditing] = useState<StockLot | null>(null);
  const [holding, setHolding] = useState<StockLot | null>(null);
  const [history, setHistory] = useState<StockLot | null>(null);
  const release = useReleaseLot();
  const columns = useLotsColumns();

  const rows = {
    names: useProductNames(cursor.list),
    onHistory: setHistory,
    manage: manage ? { onEdit: setEditing, onHold: setHolding, onRelease: release } : null,
  };

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('lots.title'), to: paths.products.lots, icon: IconStack2 }]}
          />
        </PageHeader.Start>
      </PageHeader>
      <LotsFilter />
      <LotRowsContext value={rows}>
        <CursorRecordTable
          cursor={cursor}
          columns={columns}
          stickyColumns={['number']}
          tableId="core_stock_lots"
          empty={filtered ? <EmptyList /> : <NoLots />}
          ownEmpty
        />
      </LotRowsContext>
      <LotDatesDialog lot={editing} onClose={() => setEditing(null)} />
      <LotHoldDialog lot={holding} onClose={() => setHolding(null)} />
      <LotHistorySheet lot={history} onClose={() => setHistory(null)} />
    </PageContainer>
  );
};
