import { Form, Input } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useFormContext } from 'react-hook-form';
import { currencyDecimals } from '~/lib/money';
import { PluginsSelect } from '~/modules/products/PluginsSelect';
import { useLoyaltyT } from '../i18n';
import type { ProgramDraft } from './programDraft';

type NumberName = 'pointValue' | 'expiryMonths' | 'tierWindowMonths';

/** A number typed in, its unit after it; empty saves none. `scale` is how many decimals it takes. */
export const NumberField = ({
  name,
  label,
  hint,
  unit,
  scale = 0,
}: {
  name: NumberName;
  label: string;
  hint?: ReactNode;
  /** What it counts, after the box: "MNT", "months". */
  unit?: string;
  scale?: number;
}) => {
  const { control } = useFormContext<ProgramDraft>();

  return (
    <Form.Field
      control={control}
      name={name}
      render={({ field }) => (
        <Form.Item>
          <Form.Label>{label}</Form.Label>
          <div className="flex items-center gap-2">
            <Form.Control>
              <Input.Number
                value={field.value === '' ? undefined : field.value}
                onChange={(value) => field.onChange(value ?? '')}
                onBlur={field.onBlur}
                scale={scale}
                min={0}
                className="max-w-40"
              />
            </Form.Control>
            {unit && <span className="text-sm text-muted-foreground">{unit}</span>}
          </div>
          {hint && <Form.Description>{hint}</Form.Description>}
          <Form.Message />
        </Form.Item>
      )}
    />
  );
};

/** The plugins picker, named by its field's label. */
const PluginsField = ({
  value,
  onChange,
}: {
  value: string[];
  onChange: (plugins: string[]) => void;
}) => {
  const t = useLoyaltyT();
  const { formItemId } = Form.useField();

  return (
    <PluginsSelect
      id={formItemId}
      value={value}
      onChange={onChange}
      placeholder={t('program.plugins-placeholder')}
    />
  );
};

/** Its name, what a point is worth in the organisation's currency, and the plugins that use it. */
export const GeneralSection = ({ currency }: { currency: string }) => {
  const t = useLoyaltyT();
  const { control } = useFormContext<ProgramDraft>();

  return (
    <Form.Section title={t('program.general')} description={t('program.general-description')}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Form.Field
          control={control}
          name="name"
          render={({ field }) => (
            <Form.Item>
              <Form.Label required>{t('program.name')}</Form.Label>
              <Form.Control>
                <Input {...field} maxLength={100} placeholder={t('program.name-placeholder')} />
              </Form.Control>
              <Form.Message />
            </Form.Item>
          )}
        />
        <NumberField
          name="pointValue"
          label={t('program.point-value')}
          hint={t('program.point-value-hint')}
          unit={currency}
          scale={currencyDecimals(currency)}
        />
      </div>
      <Form.Field
        control={control}
        name="plugins"
        render={({ field }) => (
          <Form.Item>
            <Form.Label>{t('program.plugins')}</Form.Label>
            <PluginsField value={field.value} onChange={field.onChange} />
            <Form.Description>{t('program.plugins-hint')}</Form.Description>
            <Form.Message />
          </Form.Item>
        )}
      />
    </Form.Section>
  );
};

/** How long earned points last. */
export const ExpirySection = () => {
  const t = useLoyaltyT();

  return (
    <Form.Section title={t('program.expiry')} description={t('program.expiry-description')}>
      <NumberField
        name="expiryMonths"
        label={t('program.expiry-months')}
        hint={t('program.expiry-hint')}
        unit={t('program.months')}
      />
    </Form.Section>
  );
};
