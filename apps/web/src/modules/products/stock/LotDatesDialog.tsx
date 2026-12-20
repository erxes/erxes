import type { StockLot } from '@erxes/core-contract';
import { parseISO } from 'date-fns';
import { Button, DatePicker, Dialog, Label, Spinner, toIsoDay } from 'erxes-ui';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useStockT } from './i18n';
import { useLotUpdate } from './useLotUpdate';

/** A day picked in the calendar, `yyyy-MM-dd`, or null when cleared. */
const dayOf = (picked: unknown) => (picked instanceof Date ? toIsoDay(picked) : null);

const DayField = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (day: string | null) => void;
}) => {
  const id = useId();

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <DatePicker
        id={id}
        value={value ? parseISO(value) : undefined}
        defaultMonth={value ? parseISO(value) : undefined}
        onChange={(picked) => onChange(dayOf(picked))}
        allowNull
        clearable
      />
    </div>
  );
};

type TLotDates = Pick<StockLot, 'expiresOn' | 'madeOn'>;

const LotDatesForm = ({ lot, onDone }: { lot: StockLot; onDone: () => void }) => {
  const t = useStockT();

  const { control, handleSubmit } = useForm<TLotDates>({
    defaultValues: { expiresOn: lot.expiresOn, madeOn: lot.madeOn },
  });

  const update = useLotUpdate({ failed: t('lots.save-failed'), onDone });

  const save = (dates: TLotDates) => update.mutate({ id: lot.id, ...dates });

  return (
    <form
      onSubmit={(event) => void handleSubmit(save)(event)}
      noValidate
      className="flex flex-col gap-4"
    >
      <Controller
        control={control}
        name="expiresOn"
        render={({ field }) => (
          <DayField label={t('lots.expires')} value={field.value} onChange={field.onChange} />
        )}
      />
      <Controller
        control={control}
        name="madeOn"
        render={({ field }) => (
          <DayField label={t('lots.made')} value={field.value} onChange={field.onChange} />
        )}
      />
      <Dialog.Footer>
        <Button type="button" variant="outline" onClick={onDone} disabled={update.isPending}>
          {t('cancel')}
        </Button>
        <Button type="submit" disabled={update.isPending}>
          {update.isPending && <Spinner size="sm" />}
          {t('save')}
        </Button>
      </Dialog.Footer>
    </form>
  );
};

/** Changes a lot's expiry and make day; either can be cleared. */
export const LotDatesDialog = ({ lot, onClose }: { lot: StockLot | null; onClose: () => void }) => {
  const t = useStockT();

  return (
    <Dialog open={!!lot} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Content>
        <Dialog.HeaderCombined
          title={lot ? `${t('lots.edit-dates')} · ${lot.number}` : t('lots.edit-dates')}
          description={t('lots.dates-description')}
        />
        {lot && <LotDatesForm key={lot.id} lot={lot} onDone={onClose} />}
      </Dialog.Content>
    </Dialog>
  );
};
