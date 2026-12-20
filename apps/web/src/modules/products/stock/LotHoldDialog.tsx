import type { StockLot } from '@erxes/core-contract';
import { IconHandStop } from '@tabler/icons-react';
import { Button, Dialog, Label, Spinner, Textarea } from 'erxes-ui';
import { type SubmitEvent, useId, useState } from 'react';
import { useStockT } from './i18n';
import { useLotUpdate } from './useLotUpdate';

/** Mounted per opening, so the reason starts empty each time. */
const LotHoldForm = ({ lot, onDone }: { lot: StockLot; onDone: () => void }) => {
  const t = useStockT();
  const id = useId();
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const update = useLotUpdate({ failed: t('lots.hold-failed'), onDone });

  const hold = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    const holdReason = reason.trim();

    if (!holdReason) {
      setMissing(true);

      return;
    }

    update.mutate({ id: lot.id, holdReason });
  };

  return (
    <form onSubmit={hold} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id}>{t('lots.reason')}</Label>
        <Textarea
          id={id}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setMissing(false);
          }}
          placeholder={t('lots.reason-placeholder')}
          maxLength={500}
          aria-invalid={missing}
        />
        {missing && <p className="text-xs text-destructive">{t('lots.reason-required')}</p>}
      </div>
      <Dialog.Footer>
        <Button type="button" variant="outline" onClick={onDone} disabled={update.isPending}>
          {t('cancel')}
        </Button>
        <Button type="submit" disabled={update.isPending}>
          {update.isPending ? <Spinner size="sm" /> : <IconHandStop />}
          {t('lots.put-on-hold')}
        </Button>
      </Dialog.Footer>
    </form>
  );
};

/**
 * Puts a lot on hold with a reason (a recall, a quality check): on hand, but not for sale and
 * never picked until a member releases it.
 */
export const LotHoldDialog = ({ lot, onClose }: { lot: StockLot | null; onClose: () => void }) => {
  const t = useStockT();

  return (
    <Dialog open={!!lot} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Content className="max-w-md">
        <Dialog.HeaderCombined
          title={lot ? `${t('lots.put-on-hold')} · ${lot.number}` : t('lots.put-on-hold')}
          description={t('lots.hold-description')}
        />
        {lot && <LotHoldForm key={lot.id} lot={lot} onDone={onClose} />}
      </Dialog.Content>
    </Dialog>
  );
};
