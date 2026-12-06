import { zodResolver } from '@hookform/resolvers/zod';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Dialog, Form, Input, Spinner, useToast } from 'erxes-ui';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useForm, useFormContext } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

type T = TFunction<'settings', 'payments.ebarimt'>;

/** The API checks the same rules. */
const billSchema = (t: T) =>
  z.object({
    billId: z
      .string()
      .trim()
      .regex(/^\d{33}$/, { error: t('bill-id-format', 'The bill number has 33 digits') }),
    billDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/, {
        error: t('bill-date-format', 'As the portal shows it: YYYY-MM-DD HH:MM:SS'),
      }),
    lottery: z.string().trim().max(40),
  });

type BillForm = z.infer<ReturnType<typeof billSchema>>;

const BillField = ({
  name,
  label,
  hint,
  required = false,
}: {
  name: keyof BillForm;
  label: string;
  hint: string;
  required?: boolean;
}) => {
  const { control } = useFormContext<BillForm>();

  return (
    <Form.Field
      control={control}
      name={name}
      render={({ field }) => (
        <Form.Item>
          <Form.Label required={required}>{label}</Form.Label>
          <Form.Control>
            <Input {...field} autoComplete="off" aria-required={required} />
          </Form.Control>
          <Form.Description>{hint}</Form.Description>
          <Form.Message />
        </Form.Item>
      )}
    />
  );
};

/** Records the bill; once done, refreshes the receipts and calls `onDone`. */
const useMarkIssued = (onDone: () => void) => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt' });
  const { toast } = useToast();
  const client = useQueryClient();

  return useMutation(
    orpc.ebarimt.markIssued.mutationOptions({
      onSuccess: () => {
        toast({ title: t('issued-recorded', 'Recorded as issued'), variant: 'success' });
        void client.invalidateQueries({ queryKey: orpc.ebarimt.receipts.key() });
        void client.invalidateQueries({ queryKey: orpc.integrations.list.key() });
        onDone();
      },
      onError: (error) => toast({ title: messageOf(error), variant: 'destructive' }),
    }),
  );
};

/**
 * Records the bill the eBarimt portal shows for an unconfirmed receipt. Its number and date
 * must match the portal exactly: a later refund returns the bill by them.
 */
export const MarkIssued = ({ id }: { id: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'payments.ebarimt' });
  const [open, setOpen] = useState(false);
  const mark = useMarkIssued(() => setOpen(false));

  const warning = t(
    'issued-description',
    'Copy the bill number and date exactly as the portal shows them: a refund later returns the bill by them, and a wrong one cannot be returned.',
  );

  const form = useForm<BillForm>({
    mode: 'onTouched',
    defaultValues: { billId: '', billDate: '', lottery: '' },
    resolver: zodResolver(billSchema(t)),
  });

  const onSubmit = ({ lottery, ...bill }: BillForm) =>
    mark.mutate({ id, ...bill, lottery: lottery || undefined });

  const change = (next: boolean) => {
    if (!next) form.reset();
    setOpen(next);
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        {t('already-issued', 'Already issued')}
      </Button>
      <Dialog.Content>
        <Dialog.HeaderCombined
          title={t('issued-title', 'Record the bill the eBarimt portal shows')}
          description={warning}
        />
        {/* The header reads the warning to screen readers; this shows it to everyone else. */}
        <p aria-hidden className="text-sm text-warning-text">
          {warning}
        </p>
        <Form {...form}>
          <form
            onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
            className="flex flex-col gap-4"
            noValidate
          >
            <BillField
              name="billId"
              label={t('bill-id', 'Bill number (ДДТД)')}
              hint={t('bill-id-hint', '33 digits')}
              required
            />
            <BillField
              name="billDate"
              label={t('bill-date', 'Date issued')}
              hint={t('bill-date-hint', 'YYYY-MM-DD HH:MM:SS')}
              required
            />
            <BillField
              name="lottery"
              label={t('lottery', 'Lottery number')}
              hint={t('lottery-hint', 'If the bill has one')}
            />
            <Dialog.Footer>
              <Button
                type="button"
                variant="outline"
                onClick={() => change(false)}
                disabled={mark.isPending}
              >
                {t('cancel', 'Cancel')}
              </Button>
              <Button type="submit" disabled={mark.isPending}>
                {mark.isPending && <Spinner size="sm" />}
                {t('record-issued', 'Record as issued')}
              </Button>
            </Dialog.Footer>
          </form>
        </Form>
      </Dialog.Content>
    </Dialog>
  );
};
