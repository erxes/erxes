import type { StockLot } from '@erxes/core-contract';
import { Sheet } from 'erxes-ui';
import { useStockT } from './i18n';
import { MovesList } from './StockMoves';

/**
 * A lot's history: every document that moved it, newest first, with the app, the place and the
 * count. A recall starts here: it names where the lot came from and where it went.
 */
export const LotHistorySheet = ({
  lot,
  onClose,
}: {
  lot: StockLot | null;
  onClose: () => void;
}) => {
  const t = useStockT();

  return (
    <Sheet open={!!lot} onOpenChange={(open) => !open && onClose()}>
      <Sheet.View>
        <Sheet.Header>
          <Sheet.Title>
            {lot ? `${t('lots.history')} · ${lot.number}` : t('lots.history')}
          </Sheet.Title>
          <Sheet.Description>{t('lots.history-description')}</Sheet.Description>
          <Sheet.Close />
        </Sheet.Header>
        <Sheet.Content>
          {lot && <MovesList filter={{ lotId: lot.id }} onOpen={onClose} />}
        </Sheet.Content>
      </Sheet.View>
    </Sheet>
  );
};
