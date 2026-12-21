import type { StockMove, StockMoveQuery } from '@erxes/core-contract';
import type { z } from 'zod';
import { orpc } from '@erxes/core-contract/client';
import { IconX } from '@tabler/icons-react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, cn, PanelSection, Spinner, useFormat } from 'erxes-ui';
import { QueryState } from '~/components/QueryState';
import { forwardPaging } from '~/lib/cursorList';
import { pluginTitle, useInstalledPlugins } from '../useCatalogContext';
import { useStockT } from './i18n';
import { LotExpiry } from './LotExpiry';
import { MoveDocument } from './MoveDocument';
import { type Place, placeFilter, usePlaceName, useStockLocations } from './useStock';

/** A count with its sign: "+5", "-2". */
const useSigned = () => {
  const fmt = useFormat();

  return (value: number) => `${value > 0 ? '+' : ''}${fmt.number(value)}`;
};

/**
 * One move: the plugin and its document, the count; then where (place, location, lot) and
 * when. A move that only reserves or expects goods says so instead of a count.
 */
const MoveRow = ({
  move,
  location,
  onOpen,
}: {
  move: StockMove;
  location: string | undefined;
  onOpen?: () => void;
}) => {
  const t = useStockT();
  const fmt = useFormat();
  const signed = useSigned();
  const placeName = usePlaceName();
  const { plugins } = useInstalledPlugins();

  const pending = [
    move.soonOut !== 0 && t('moves.reserved', { count: signed(move.soonOut) }),
    move.soonIn !== 0 && t('moves.coming', { count: signed(move.soonIn) }),
  ].filter(Boolean);

  const where = [placeName(move), location, move.lotNumber].filter(Boolean).join(' · ');

  return (
    <li className="flex flex-col gap-0.5 py-2 text-xs">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-medium">
          {move.source === 'core' ? 'erxes' : pluginTitle(plugins, move.source)}
          <span className="font-normal text-muted-foreground">
            {' · '}
            <MoveDocument move={move} onOpen={onOpen} />
          </span>
        </span>
        {pending.length > 0 && <span className="text-muted-foreground">{pending.join(', ')}</span>}
        {move.count !== 0 && (
          <span
            className={cn(
              'font-medium tabular-nums',
              move.count > 0 ? 'text-success-text' : 'text-destructive-text',
            )}
          >
            {signed(move.count)}
          </span>
        )}
      </div>
      <div className="flex items-center gap-2 text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">{where}</span>
        <LotExpiry expiresOn={move.expiresOn} />
        <span className="shrink-0">{fmt.dateTime(move.date)}</span>
      </div>
    </li>
  );
};

/** `stockMoves.list`'s filters: a product's moves, in a place, or a lot's. */
type MovesFilter = Pick<
  z.input<typeof StockMoveQuery>,
  'productId' | 'branchId' | 'departmentId' | 'lotId'
>;

/**
 * The moves `filter` picks, newest first; older ones load on demand. `onOpen` runs before a
 * move's document opens beside the page, for a sheet that would cover it.
 */
export const MovesList = ({ filter, onOpen }: { filter: MovesFilter; onOpen?: () => void }) => {
  const t = useStockT();
  const locations = useStockLocations();

  const moves = useInfiniteQuery(
    orpc.stockMoves.list.infiniteOptions({
      input: (page) => ({ ...page, ...filter }),
      ...forwardPaging(30),
    }),
  );

  const rows = moves.data?.pages.flatMap((page) => page.data) ?? [];

  const locationName = (id: string | null) =>
    locations.data?.data.find((location) => location.id === id)?.name;

  return (
    <QueryState
      query={moves}
      isEmpty={() => !rows.length}
      empty={<p className="px-1 py-2 text-xs text-muted-foreground">{t('moves.empty')}</p>}
    >
      {() => (
        <>
          <ul className="divide-y px-1">
            {rows.map((move) => (
              <MoveRow
                key={move.id}
                move={move}
                location={locationName(move.locationId)}
                onOpen={onOpen}
              />
            ))}
          </ul>
          {moves.hasNextPage && (
            <Button
              variant="outline"
              size="sm"
              className="self-center"
              disabled={moves.isFetchingNextPage}
              onClick={() => void moves.fetchNextPage()}
            >
              {moves.isFetchingNextPage && <Spinner size="sm" />}
              {t('moves.older')}
            </Button>
          )}
        </>
      )}
    </QueryState>
  );
};

/**
 * The moves behind a product's stock, newest first: in every place, or in `place` with a way
 * back to all.
 */
export const StockMoves = ({
  productId,
  place,
  onAllPlaces,
}: {
  productId: string;
  place: Place | null;
  onAllPlaces: () => void;
}) => {
  const t = useStockT();
  const placeName = usePlaceName();

  return (
    <PanelSection
      title={place ? t('moves.title-in', { place: placeName(place) }) : t('moves.title')}
    >
      {place && (
        <Button variant="outline" size="xs" className="self-start" onClick={onAllPlaces}>
          <IconX />
          {t('moves.all-places')}
        </Button>
      )}
      <MovesList filter={{ productId, ...(place && placeFilter(place)) }} />
    </PanelSection>
  );
};
