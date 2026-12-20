import type { StockLot } from '@erxes/core-contract';
import { IconCalendarDue, IconStack2 } from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Combobox,
  Command,
  Empty,
  Filter,
  PageContainer,
  PageHeader,
  PageSubHeader,
} from 'erxes-ui';
import { useState } from 'react';
import { CursorRecordTable } from '~/components/CursorRecordTable';
import { EmptyList } from '~/components/EmptyList';
import { OptionFilter, type OptionFilterProps } from '~/components/OptionFilter';
import { paths } from '~/lib/paths';
import { useCanManageProducts } from '../useProducts';
import { useStockT } from './i18n';
import { LotDatesDialog } from './LotDatesDialog';
import { useLotsColumns } from './lotsColumns';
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

/**
 * Products › Lots: every lot and serial number with its product, expiry and what is in stock,
 * newest first. Members who manage products fix a lot's dates.
 */
export const LotsPage = () => {
  const t = useStockT();
  const manage = useCanManageProducts();
  const { cursor, filtered } = useLots();
  const [editing, setEditing] = useState<StockLot | null>(null);
  const columns = useLotsColumns(cursor.list, manage ? setEditing : null);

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
      <CursorRecordTable
        cursor={cursor}
        columns={columns}
        stickyColumns={['number']}
        tableId="core_stock_lots"
        empty={filtered ? <EmptyList /> : <NoLots />}
        ownEmpty
      />
      <LotDatesDialog lot={editing} onClose={() => setEditing(null)} />
    </PageContainer>
  );
};
