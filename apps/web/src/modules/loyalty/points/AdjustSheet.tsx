import type { LoyaltyBalance, LoyaltyProgram } from '@erxes/core-contract';
import { isApiError, orpc } from '@erxes/core-contract/client';
import { LOYALTY_POINTS_MAX } from '@erxes/core-contract/loyaltyRules';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Form, Input, Textarea, useToast } from 'erxes-ui';
import { type UseFormReturn, useForm, useFormContext } from 'react-hook-form';
import { z } from 'zod';
import { FormSheet } from '~/components/FormSheet';
import { Segmented } from '~/components/Segmented';
import { type LoyaltyT, useLoyaltyT } from '../i18n';
import { type LoyaltyOwner, refusalOf, useLedgerRefresh, usePoints } from '../useLoyalty';

interface AdjustDraft {
  direction: 'give' | 'take';
  points: number | '';
  reason: string;
}

/** Whole points above zero, and a reason. */
const adjustRules = (t: LoyaltyT) =>
  z.custom<AdjustDraft>().superRefine((draft, issues) => {
    const fail = (path: keyof AdjustDraft, message: string) =>
      issues.addIssue({ code: 'custom', path: [path], message });

    if (
      draft.points === '' ||
      !Number.isInteger(draft.points) ||
      draft.points < 1 ||
      draft.points > LOYALTY_POINTS_MAX
    ) {
      fail('points', t('adjust.points-required'));
    }

    if (!draft.reason.trim()) fail('reason', t('adjust.reason-required'));
  });

/** Give or take, how many with what the owner holds now, and why. */
const AdjustFields = ({ balance }: { balance: LoyaltyBalance }) => {
  const t = useLoyaltyT();
  const points = usePoints();
  const { control } = useFormContext<AdjustDraft>();

  return (
    <>
      <Form.Field
        control={control}
        name="direction"
        render={({ field }) => (
          <Segmented
            label={t('adjust.direction')}
            value={field.value}
            onChange={field.onChange}
            options={[
              { value: 'give', label: t('adjust.give') },
              { value: 'take', label: t('adjust.take') },
            ]}
          />
        )}
      />
      <Form.Field
        control={control}
        name="points"
        render={({ field }) => (
          <Form.Item>
            <Form.Label required>{t('adjust.points')}</Form.Label>
            <Form.Control>
              <Input.Number
                value={field.value === '' ? undefined : field.value}
                onChange={(value) => field.onChange(value ?? '')}
                scale={0}
                min={0}
              />
            </Form.Control>
            <Form.Description>
              {t('adjust.balance', { points: points(balance.balance) })}
            </Form.Description>
            <Form.Message />
          </Form.Item>
        )}
      />
      <Form.Field
        control={control}
        name="reason"
        render={({ field }) => (
          <Form.Item>
            <Form.Label required>{t('adjust.reason')}</Form.Label>
            <Form.Control>
              <Textarea
                {...field}
                rows={3}
                maxLength={500}
                placeholder={t('adjust.reason-placeholder')}
              />
            </Form.Control>
            <Form.Message />
          </Form.Item>
        )}
      />
    </>
  );
};

/**
 * Saves the change and says what it did. Points it can't take land on the points field; a
 * repeat of a change whose answer was lost closes the sheet, since that change stands.
 */
const useAdjust = (form: UseFormReturn<AdjustDraft>, close: () => void) => {
  const t = useLoyaltyT();
  const points = usePoints();
  const refresh = useLedgerRefresh();
  const { toast } = useToast();

  return useMutation(
    orpc.loyalty.adjust.mutationOptions({
      onSuccess: ({ entry }) => {
        refresh();
        toast({
          title:
            entry.amount > 0
              ? t('adjust.gave', { points: points(entry.amount) })
              : t('adjust.took', { points: points(-entry.amount) }),
        });
        close();
      },
      onError: (error) => {
        if (isApiError(error, 'INSUFFICIENT_POINTS')) {
          form.setError('points', {
            message: t('adjust.insufficient', { points: points(error.data.available) }),
          });

          return;
        }

        const repeat = isApiError(error, 'DEDUPE_MISMATCH');

        refresh();

        if (repeat) close();

        toast({
          variant: 'destructive',
          title: t('adjust.failed'),
          description: repeat ? t('adjust.repeat') : refusalOf(error, t),
        });
      },
    }),
  );
};

/**
 * Gives an owner points in one programme by hand, or takes some (never below zero), with a
 * reason. `dedupeKey` is new each time the sheet opens, so a double submit, or a retry after a
 * lost answer, saves the change once.
 */
export const AdjustSheet = ({
  owner,
  balance,
  program,
  dedupeKey,
  open,
  onOpenChange,
}: {
  owner: LoyaltyOwner;
  balance: LoyaltyBalance;
  program: LoyaltyProgram;
  dedupeKey: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const t = useLoyaltyT();

  const form = useForm<AdjustDraft>({
    defaultValues: { direction: 'give', points: '', reason: '' },
    resolver: zodResolver(adjustRules(t)),
  });

  const adjust = useAdjust(form, () => onOpenChange(false));

  const submit = form.handleSubmit((draft) =>
    adjust.mutate({
      ...owner,
      programId: program.id,
      points: draft.direction === 'give' ? Number(draft.points) : -Number(draft.points),
      reason: draft.reason.trim(),
      dedupeKey,
    }),
  );

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('adjust.title', { program: program.name })}
      description={t('adjust.description')}
      submitLabel={t('adjust.submit')}
      submitting={adjust.isPending}
      onSubmit={(event) => void submit(event)}
    >
      <Form {...form}>
        <AdjustFields balance={balance} />
      </Form>
    </FormSheet>
  );
};
