import type { PlaceInventory, StockBalance } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconBuildingWarehouse, IconHistory } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  cn,
  Collapsible,
  Empty,
  PanelSection,
  ScrollArea,
  useFormat,
} from 'erxes-ui';
import { useState } from 'react';
import { QueryState } from '~/components/QueryState';
import { useStockT } from './i18n';
import { LotExpiry } from './LotExpiry';
import { StockMoves } from './StockMoves';
import { type Place, samePlace, usePlaceName } from './useStock';

/** Columns for three to five amounts, as Tailwind needs the class names written out. */
const GRID_COLUMNS: Record<number, string> = {
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
};

/**
 * On hand, reserved, what sits in held and expired lots (each only when some does) and what is
 * left to sell; a null amount is 0.
 */
const Amounts = ({ row }: { row: PlaceInventory }) => {
  const t = useStockT();
  const fmt = useFormat();
  const onHand = row.remainder ?? 0;
  const reserved = row.soonOut ?? 0;

  const amounts = [
    { label: t('tab.on-hand'), value: onHand },
    { label: t('tab.reserved'), value: reserved },
    ...(row.held ? [{ label: t('tab.held'), value: row.held }] : []),
    ...(row.expired ? [{ label: t('tab.expired'), value: row.expired }] : []),
    { label: t('tab.available'), value: onHand - reserved - row.expired - row.held },
  ];

  return (
    <dl className={cn('grid border-t', GRID_COLUMNS[amounts.length])}>
      {amounts.map(({ label, value }) => (
        <div key={label} className="flex flex-col gap-0.5 px-3 py-2">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-sm font-medium tabular-nums">{fmt.number(value)}</dd>
        </div>
      ))}
    </dl>
  );
};

/** What a place holds by location and lot, lots that expire first first. */
const Breakdown = ({ rows }: { rows: StockBalance[] }) => {
  const t = useStockT();
  const fmt = useFormat();

  return (
    <ul className="divide-y border-t">
      {rows.map((row) => (
        <li
          key={`${row.locationId ?? ''}:${row.lotId ?? ''}`}
          className="flex items-center gap-2 px-3 py-1.5 text-xs"
        >
          <span className="min-w-0 flex-1 truncate">
            {row.locationName ?? t('tab.no-location')}
            {' · '}
            {row.lotNumber ?? t('tab.no-lot')}
          </span>
          {row.heldAt && (
            <Badge variant="warning" size="sm">
              {t('lot.held')}
            </Badge>
          )}
          <LotExpiry expiresOn={row.expiresOn} />
          <span className="w-12 text-right font-medium tabular-nums">{fmt.number(row.count)}</span>
        </li>
      ))}
    </ul>
  );
};

/** One place's stock; its locations and lots fold out, and its moves are a click away. */
const PlaceStock = ({
  row,
  balances,
  onShowMoves,
}: {
  row: PlaceInventory;
  balances: StockBalance[];
  onShowMoves: (place: Place) => void;
}) => {
  const t = useStockT();
  const placeName = usePlaceName();
  // Only worth folding out when a location or lot splits the place's stock.
  const detailed = balances.some((balance) => balance.locationId || balance.lotId);

  return (
    <div className="rounded-lg border">
      <Collapsible className="flex flex-col">
        <div className="flex items-center gap-2 px-3 py-1.5">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{placeName(row)}</span>
          <Button variant="ghost" size="xs" onClick={() => onShowMoves(row)}>
            <IconHistory />
            {t('tab.place-moves')}
          </Button>
        </div>
        <Amounts row={row} />
        {detailed && (
          <>
            <Collapsible.Trigger className="flex w-full">
              <span className="flex w-full items-center gap-1 border-t px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground">
                <Collapsible.TriggerIcon className="size-2.5" />
                {t('tab.detail')}
              </span>
            </Collapsible.Trigger>
            <Collapsible.Panel>
              <Breakdown rows={balances} />
            </Collapsible.Panel>
          </>
        )}
      </Collapsible>
    </div>
  );
};

const NoStock = () => {
  const t = useStockT();

  return (
    <Empty size="sm">
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconBuildingWarehouse />
        </Empty.Media>
        <Empty.Title>{t('tab.no-stock')}</Empty.Title>
        <Empty.Description>{t('tab.no-stock-description')}</Empty.Description>
      </Empty.Header>
    </Empty>
  );
};

/** A place with nothing on hand, reserved or coming has nothing to say. */
const holdsStock = (row: PlaceInventory) =>
  [row.remainder, row.soonOut, row.soonIn].some((amount) => (amount ?? 0) !== 0);

/**
 * A product's Stock tab: each place's stock (on hand, reserved, expired, available), folding out into
 * locations and lots, then the moves behind it, newest first, all places or one.
 */
export const StockTab = ({ productId }: { productId: string }) => {
  const t = useStockT();
  const [movesPlace, setMovesPlace] = useState<Place | null>(null);

  const inventories = useQuery(
    orpc.productInventories.list.queryOptions({ input: { productIds: productId } }),
  );

  const balances = useQuery(
    orpc.stockMoves.balances.queryOptions({ input: { productIds: productId } }),
  );

  return (
    <ScrollArea className="min-h-0 flex-1" fitWidth>
      <QueryState
        query={inventories}
        className="py-12"
        isEmpty={({ data }) => !data.some(holdsStock)}
        empty={<NoStock />}
      >
        {({ data }) => (
          <PanelSection title={t('tab.places')}>
            <QueryState query={balances} className="py-6">
              {({ data: placed }) => (
                <div className="flex flex-col gap-2 pb-2">
                  {data.filter(holdsStock).map((row) => (
                    <PlaceStock
                      key={`${row.branchId ?? ''}:${row.departmentId ?? ''}`}
                      row={row}
                      balances={placed.filter((balance) => samePlace(balance, row))}
                      onShowMoves={setMovesPlace}
                    />
                  ))}
                </div>
              )}
            </QueryState>
          </PanelSection>
        )}
      </QueryState>
      <StockMoves
        productId={productId}
        place={movesPlace}
        onAllPlaces={() => setMovesPlace(null)}
      />
    </ScrollArea>
  );
};
