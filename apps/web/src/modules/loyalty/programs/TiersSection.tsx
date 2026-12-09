import { IconPlus, IconTrash } from '@tabler/icons-react';
import { Button, Form, Input } from 'erxes-ui';
import { useFieldArray, useFormContext, useFormState, useWatch } from 'react-hook-form';
import { Segmented } from '~/components/Segmented';
import { useLoyaltyT } from '../i18n';
import { NEW_TIER, type ProgramDraft } from './programDraft';
import { NumberField } from './ProgramFields';

/** Whether tiers follow the points earned or members and plugins set them, and what that means. */
const TierMode = () => {
  const t = useLoyaltyT();
  const { control } = useFormContext<ProgramDraft>();

  return (
    <Form.Field
      control={control}
      name="tierMode"
      render={({ field }) => (
        <Form.Item>
          <Form.Label>{t('program.tier-mode')}</Form.Label>
          <Form.Control>
            <Segmented
              label={t('program.tier-mode')}
              value={field.value}
              onChange={field.onChange}
              disabled={field.disabled}
              options={[
                { value: 'points', label: t('program.mode-points') },
                { value: 'manual', label: t('program.mode-manual') },
              ]}
            />
          </Form.Control>
          <Form.Description>
            {field.value === 'points'
              ? t('program.mode-points-hint')
              : t('program.mode-manual-hint')}
          </Form.Description>
        </Form.Item>
      )}
    />
  );
};

/** One tier: its name and, while tiers follow points, the points earned it starts at. */
const TierRow = ({
  index,
  byPoints,
  onRemove,
}: {
  index: number;
  byPoints: boolean;
  onRemove: () => void;
}) => {
  const t = useLoyaltyT();
  const { control } = useFormContext<ProgramDraft>();
  const name = useWatch({ control, name: `tiers.${index}.name` });

  return (
    <li className="flex items-start gap-2">
      <Form.Field
        control={control}
        name={`tiers.${index}.name`}
        render={({ field }) => (
          <Form.Item className="min-w-0 flex-1">
            <Form.Control>
              <Input
                {...field}
                aria-label={t('program.tier-name')}
                maxLength={100}
                placeholder={t('program.tier-name-placeholder')}
              />
            </Form.Control>
            <Form.Message />
          </Form.Item>
        )}
      />
      {byPoints && (
        <Form.Field
          control={control}
          name={`tiers.${index}.minPoints`}
          render={({ field }) => (
            <Form.Item className="w-48">
              <Form.Control>
                <Input.Number
                  aria-label={t('program.tier-from')}
                  value={field.value === '' ? undefined : field.value}
                  onChange={(value) => field.onChange(value ?? '')}
                  onBlur={field.onBlur}
                  scale={0}
                  min={0}
                  placeholder="0"
                />
              </Form.Control>
              <Form.Message />
            </Form.Item>
          )}
        />
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('program.remove-tier', { name: name || t('program.tier-name') })}
        onClick={onRemove}
      >
        <IconTrash />
      </Button>
    </li>
  );
};

/** A refusal of the tiers as a whole (thresholds on some tiers only, or out of order). */
const TiersError = () => {
  const { errors } = useFormState<ProgramDraft>({ name: 'tiers' });
  const message = errors.tiers?.message ?? errors.tiers?.root?.message;

  return message ? <p className="text-xs text-destructive-text">{message}</p> : null;
};

/** The tiers, lowest first, what moves owners through them and over how long. */
export const TiersSection = () => {
  const t = useLoyaltyT();
  const { control } = useFormContext<ProgramDraft>();
  const { fields, append, remove } = useFieldArray({ control, name: 'tiers' });
  const byPoints = useWatch({ control, name: 'tierMode' }) === 'points';

  return (
    <Form.Section title={t('program.tiers')} description={t('program.tiers-description')}>
      {fields.length > 0 && <TierMode />}
      {fields.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('program.no-tiers')}</p>
      ) : (
        <div className="space-y-2">
          <div className="flex gap-2 text-xs font-medium text-muted-foreground">
            <span className="flex-1">{t('program.tier-name')}</span>
            {byPoints && <span className="w-48">{t('program.tier-from-head')}</span>}
            <span className="w-7" />
          </div>
          <ul className="space-y-2">
            {fields.map((field, index) => (
              <TierRow
                key={field.id}
                index={index}
                byPoints={byPoints}
                onRemove={() => remove(index)}
              />
            ))}
          </ul>
        </div>
      )}
      <TiersError />
      <Button type="button" variant="secondary" size="sm" onClick={() => append(NEW_TIER)}>
        <IconPlus />
        {t('program.add-tier')}
      </Button>
      {byPoints && fields.length > 0 && (
        <NumberField
          name="tierWindowMonths"
          label={t('program.window')}
          hint={t('program.window-hint')}
          unit={t('program.months')}
        />
      )}
    </Form.Section>
  );
};
