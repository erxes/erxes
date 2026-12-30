import { useQuery } from '@tanstack/react-query';
import { LookupPicker, pluginJson } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import type { Picks } from './pickRules';
import { Field } from './Field';
import type { FieldInfo } from './useAutomationFields';

const PluginRecords = z.array(z.object({ value: z.string(), label: z.string() }));

const RecordPick = ({
  field,
  value,
  onChange,
  disabled,
}: {
  field: FieldInfo;
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) => {
  const { t } = useTranslation('automations');
  const { source = '', recordType = '' } = field;

  const records = useQuery({
    queryKey: ['plugin-records', source, recordType, ''],
    queryFn: () => pluginJson(source, `/automations/records/${recordType}`, PluginRecords),
    staleTime: 60_000,
  });

  return (
    <Field label={field.label}>
      <LookupPicker
        multiple
        lookup={{
          options: records.data ?? [],
          loading: records.isPending,
          error: records.error,
        }}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        placeholder={t('any-record', 'Any {{label}}', { label: field.label.toLowerCase() })}
      />
    </Field>
  );
};

export const RecordPicks = ({
  fields,
  picks,
  onChange,
  disabled,
}: {
  fields: FieldInfo[];
  picks: Picks;
  onChange: (next: Picks) => void;
  disabled?: boolean;
}) =>
  fields.map((field) => (
    <RecordPick
      key={field.path}
      field={field}
      value={picks[field.path] ?? []}
      onChange={(ids) => onChange({ ...picks, [field.path]: ids })}
      disabled={disabled}
    />
  ));
