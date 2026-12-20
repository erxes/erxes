import type { StockLot } from '@erxes/core-contract';
import { productSearchQueries } from '@erxes/core-contract/client';
import {
  IconCalendarDue,
  IconCalendarEvent,
  IconCircleCheck,
  IconDots,
  IconEdit,
  IconHandStop,
  IconHash,
  IconHistory,
  IconPackage,
  IconStack2,
  type Icon,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  DropdownMenu,
  RecordTable,
  RecordTableInlineCell,
  type RecordTableColumnDef,
  useFormat,
} from 'erxes-ui';
import { createContext, use, useMemo } from 'react';
import { useOpenProduct } from '../useProducts';
import { type StockT, useStockT } from './i18n';
import { LotExpiry } from './LotExpiry';

type Column = RecordTableColumnDef<StockLot>;

/**
 * What the rows show and do beyond the lot itself: product names, and what a member does to a lot
 * (see its history; with products to manage, edit or hold it).
 */
export interface LotRows {
  names: Map<string, string>;
  onHistory: (lot: StockLot) => void;
  manage: {
    onEdit: (lot: StockLot) => void;
    onHold: (lot: StockLot) => void;
    onRelease: (lot: StockLot) => void;
  } | null;
}

/**
 * Read by the cells rather than built into the columns, so the columns keep their identity while
 * names load and the page renders, and a cell (with its open menu) is not remounted.
 */
export const LotRowsContext = createContext<LotRows>({
  names: new Map(),
  onHistory: () => {},
  manage: null,
});

const head = (icon: Icon, label: string) => () => (
  <RecordTable.InlineHead icon={icon} label={label} />
);

/**
 * What the table hands a cell. Each cell below is a column's `cell` itself, made once here: a
 * renderer written inline in `columns` would be a new component whenever the columns are made
 * again (the language loading), and React would remount the cell, closing an open menu.
 */
interface LotCell {
  row: { original: StockLot };
}

/** The lot's product by name, opening it in the side panel. */
const ProductCell = ({ row: { original: lot } }: LotCell) => {
  const { openProduct } = useOpenProduct();
  const { productId } = lot;
  const name = use(LotRowsContext).names.get(productId);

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

const MadeCell = ({ row: { original: lot } }: LotCell) => {
  const t = useStockT();
  const fmt = useFormat();
  const day = lot.madeOn;

  return day ? (
    <RecordTableInlineCell>{fmt.date(day)}</RecordTableInlineCell>
  ) : (
    <RecordTableInlineCell variant="muted">{t('lots.none')}</RecordTableInlineCell>
  );
};

const ExpiryCell = ({ row: { original: lot } }: LotCell) => {
  const t = useStockT();
  const day = lot.expiresOn;

  return day ? (
    <RecordTableInlineCell>
      <LotExpiry expiresOn={day} plain />
    </RecordTableInlineCell>
  ) : (
    <RecordTableInlineCell variant="muted">{t('lots.none')}</RecordTableInlineCell>
  );
};

const CountCell = ({ row: { original: lot } }: LotCell) => {
  const fmt = useFormat();

  return (
    <RecordTableInlineCell className="justify-end">
      <span className="tabular-nums">{fmt.number(lot.count)}</span>
    </RecordTableInlineCell>
  );
};

/** The names of the products on the rows, read once for the page. */
export const useProductNames = (lots: StockLot[]) => {
  const ids = [...new Set(lots.map((lot) => lot.productId))].slice(0, 100);
  const query = useQuery({ ...productSearchQueries.byIds(ids), enabled: ids.length > 0 });
  const products = query.data?.data;

  return useMemo(
    () => new Map((products ?? []).map((product) => [product.id, product.name])),
    [products],
  );
};

/** On hold with its reason, else for sale. */
const StatusCell = ({ row: { original: lot } }: LotCell) => {
  const t = useStockT();

  return lot.heldAt ? (
    <RecordTableInlineCell>
      <span className="flex min-w-0 items-center gap-2">
        <Badge variant="warning" size="sm">
          {t('lot.held')}
        </Badge>
        <span className="truncate text-muted-foreground" title={lot.holdReason ?? undefined}>
          {lot.holdReason}
        </span>
      </span>
    </RecordTableInlineCell>
  ) : (
    <RecordTableInlineCell variant="muted">{t('lots.for-sale')}</RecordTableInlineCell>
  );
};

/** The lot's number, opening its history. */
const NumberCell = ({ row: { original: lot } }: LotCell) => {
  const { onHistory } = use(LotRowsContext);

  return (
    <RecordTableInlineCell>
      <button
        type="button"
        className="truncate font-mono hover:underline"
        onClick={() => onHistory(lot)}
      >
        {lot.number}
      </button>
    </RecordTableInlineCell>
  );
};

const ActionsCell = ({ row: { original: lot } }: LotCell) => {
  const t = useStockT();
  const actions = use(LotRowsContext);
  const { manage } = actions;

  return (
    <RecordTableInlineCell>
      <DropdownMenu>
        <DropdownMenu.Trigger
          render={<Button variant="ghost" size="icon" aria-label={t('lots.actions')} />}
        >
          <IconDots />
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end">
          <DropdownMenu.Item onClick={() => actions.onHistory(lot)}>
            <IconHistory /> {t('lots.history')}
          </DropdownMenu.Item>
          {manage && (
            <>
              <DropdownMenu.Item onClick={() => manage.onEdit(lot)}>
                <IconEdit /> {t('lots.edit-dates')}
              </DropdownMenu.Item>
              {lot.heldAt ? (
                <DropdownMenu.Item onClick={() => manage.onRelease(lot)}>
                  <IconCircleCheck /> {t('lots.release')}
                </DropdownMenu.Item>
              ) : (
                <DropdownMenu.Item onClick={() => manage.onHold(lot)}>
                  <IconHandStop /> {t('lots.put-on-hold')}
                </DropdownMenu.Item>
              )}
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu>
    </RecordTableInlineCell>
  );
};

const columns = (t: StockT): Column[] => [
  {
    id: 'number',
    accessorKey: 'number',
    header: head(IconHash, t('lots.number')),
    cell: NumberCell,
    size: 200,
  },
  { id: 'product', header: head(IconPackage, t('lots.product')), cell: ProductCell, size: 260 },
  {
    id: 'expiresOn',
    header: head(IconCalendarDue, t('lots.expires')),
    cell: ExpiryCell,
    size: 200,
  },
  { id: 'madeOn', header: head(IconCalendarEvent, t('lots.made')), cell: MadeCell, size: 150 },
  { id: 'count', header: head(IconStack2, t('lots.in-stock')), cell: CountCell, size: 120 },
  { id: 'status', header: head(IconHandStop, t('lots.status')), cell: StatusCell, size: 240 },
  { id: 'actions', header: () => null, cell: ActionsCell, size: 48 },
];

/** The lots table's columns; product names and each lot's actions come from `LotRowsContext`. */
export const useLotsColumns = () => columns(useStockT());
