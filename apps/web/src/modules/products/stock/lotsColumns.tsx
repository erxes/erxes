import type { StockLot } from '@erxes/core-contract';
import { productSearchQueries } from '@erxes/core-contract/client';
import {
  IconCalendarDue,
  IconCalendarEvent,
  IconEdit,
  IconHash,
  IconPackage,
  IconStack2,
  type Icon,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  RecordTable,
  RecordTableInlineCell,
  type RecordTableColumnDef,
  useFormat,
} from 'erxes-ui';
import { useOpenProduct } from '../useProducts';
import { type StockT, useStockT } from './i18n';
import { LotExpiry } from './LotExpiry';

type Column = RecordTableColumnDef<StockLot>;

const head = (icon: Icon, label: string) => () => (
  <RecordTable.InlineHead icon={icon} label={label} />
);

/** The lot's product by name, opening it in the side panel. */
const ProductCell = ({ productId, name }: { productId: string; name: string | undefined }) => {
  const { openProduct } = useOpenProduct();

  return (
    <RecordTableInlineCell>
      <button
        type="button"
        className="truncate font-medium hover:underline"
        onClick={() => openProduct(productId)}
      >
        {name ?? productId}
      </button>
    </RecordTableInlineCell>
  );
};

const DayCell = ({ day }: { day: string | null }) => {
  const t = useStockT();
  const fmt = useFormat();

  return day ? (
    <RecordTableInlineCell>{fmt.date(day)}</RecordTableInlineCell>
  ) : (
    <RecordTableInlineCell variant="muted">{t('lots.none')}</RecordTableInlineCell>
  );
};

const ExpiryCell = ({ day }: { day: string | null }) => {
  const t = useStockT();

  return day ? (
    <RecordTableInlineCell>
      <LotExpiry expiresOn={day} plain />
    </RecordTableInlineCell>
  ) : (
    <RecordTableInlineCell variant="muted">{t('lots.none')}</RecordTableInlineCell>
  );
};

const CountCell = ({ count }: { count: number }) => {
  const fmt = useFormat();

  return (
    <RecordTableInlineCell className="justify-end">
      <span className="tabular-nums">{fmt.number(count)}</span>
    </RecordTableInlineCell>
  );
};

/** The names of the products on the rows, read once for the page. */
const useProductNames = (lots: StockLot[]) => {
  const ids = [...new Set(lots.map((lot) => lot.productId))].slice(0, 100);
  const query = useQuery({ ...productSearchQueries.byIds(ids), enabled: ids.length > 0 });

  return new Map((query.data?.data ?? []).map((product) => [product.id, product.name]));
};

const columns = (
  t: StockT,
  names: Map<string, string>,
  onEdit: ((lot: StockLot) => void) | null,
): Column[] => [
  {
    id: 'number',
    accessorKey: 'number',
    header: head(IconHash, t('lots.number')),
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <span className="truncate font-mono">{row.original.number}</span>
      </RecordTableInlineCell>
    ),
    size: 200,
  },
  {
    id: 'product',
    header: head(IconPackage, t('lots.product')),
    cell: ({ row }) => (
      <ProductCell productId={row.original.productId} name={names.get(row.original.productId)} />
    ),
    size: 260,
  },
  {
    id: 'expiresOn',
    header: head(IconCalendarDue, t('lots.expires')),
    cell: ({ row }) => <ExpiryCell day={row.original.expiresOn} />,
    size: 200,
  },
  {
    id: 'madeOn',
    header: head(IconCalendarEvent, t('lots.made')),
    cell: ({ row }) => <DayCell day={row.original.madeOn} />,
    size: 150,
  },
  {
    id: 'count',
    header: head(IconStack2, t('lots.in-stock')),
    cell: ({ row }) => <CountCell count={row.original.count} />,
    size: 120,
  },
  ...(onEdit
    ? [
        {
          id: 'edit',
          header: () => null,
          cell: ({ row }) => (
            <RecordTableInlineCell>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('lots.edit-dates')}
                onClick={() => onEdit(row.original)}
              >
                <IconEdit />
              </Button>
            </RecordTableInlineCell>
          ),
          size: 48,
        } satisfies Column,
      ]
    : []),
];

/** The lots table's columns; `onEdit`, for members who manage products, edits a lot's dates. */
export const useLotsColumns = (lots: StockLot[], onEdit: ((lot: StockLot) => void) | null) =>
  columns(useStockT(), useProductNames(lots), onEdit);
