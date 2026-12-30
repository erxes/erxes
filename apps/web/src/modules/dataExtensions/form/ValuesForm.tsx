import type {
  DataExtensionField,
  DataExtensionFieldType,
  DataExtensionValues,
} from '@erxes/core-contract';
import { useQuery } from '@tanstack/react-query';
import { PanelFormRow, PanelSection } from 'erxes-ui';
import { type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { groupsQuery } from '../dataQueries';
import { fieldState, type Value } from '../values';
import { ValueInput } from './ValueInput';

/** The types whose input fits half the form's width; two of them share a line. */
const SHORT_TYPES: ReadonlySet<DataExtensionFieldType> = new Set([
  'text',
  'email',
  'phone',
  'number',
  'percent',
  'currency',
  'rating',
  'boolean',
  'date',
  'dateTime',
  'select',
  'member',
  'autoNumber',
]);

interface ValuesFormProps {
  /** The fields to ask for, in order (`formFields`). */
  fields: DataExtensionField[];
  values: DataExtensionValues;
  /** Left out, every value shows as text to read: values the record's plugin keeps. */
  onChange?: (key: string, value: Value) => void;
  /** A field's problem by its key, from the last save. */
  errors?: Record<string, string>;
  disabled?: boolean;
  /** Given, the fields outside a group show under a section of this title, as groups do. */
  ungroupedTitle?: string;
}

const FieldRow = ({
  field,
  values,
  onChange,
  error,
  disabled,
}: Omit<ValuesFormProps, 'fields' | 'errors' | 'ungroupedTitle'> & {
  field: DataExtensionField;
  error?: string;
}) => {
  const id = useId();
  const state = fieldState(field, values);
  const locked = state.locked || !onChange;
  const required = state.required;
  const { t } = useTranslation('data', { keyPrefix: 'form' });

  return (
    <PanelFormRow
      label={field.label}
      required={required && !locked}
      error={error}
      hint={
        field.settings.readOnly
          ? t('read-only-hint', 'Only members who manage the data model change it.')
          : (field.description ?? undefined)
      }
      htmlFor={id}
    >
      <ValueInput
        id={id}
        field={field}
        value={values[field.key]}
        locked={locked}
        disabled={disabled}
        onChange={(value) => onChange?.(field.key, value)}
      />
    </PanelFormRow>
  );
};

/** The short fields two to a line where there is room, the long ones on a line of their own. */
const FieldGrid = ({ children }: { children: ReactNode }) => (
  <div className="@container">
    <div className="grid grid-cols-1 items-start gap-x-3 gap-y-4 @sm:grid-cols-2">{children}</div>
  </div>
);

/**
 * Inputs for a record's fields, under their groups: a field shows while its `visibleWhen`
 * holds and is required while `requiredWhen` does, as the API checks them on save. What draws
 * it gives it its padding.
 */
export const ValuesForm = ({
  fields,
  values,
  onChange,
  errors = {},
  disabled,
  ungroupedTitle,
}: ValuesFormProps) => {
  const shown = fields.filter((field) => fieldState(field, values).visible);
  // Ungrouped fields first, then each group's in the groups' order.
  const listed = useQuery(groupsQuery(fields[0]?.recordType ?? null)).data?.data ?? [];
  const labels = new Map(listed.map((group) => [group.id, group.label]));

  const groupOf = (field: DataExtensionField) =>
    field.groupId && labels.has(field.groupId) ? field.groupId : '';

  const used = new Set(shown.map(groupOf));
  const groups = ['', ...listed.map((group) => group.id)].filter((id) => used.has(id));

  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => {
        const rows = shown
          .filter((field) => groupOf(field) === group)
          .map((field) => (
            <div key={field.id} className={SHORT_TYPES.has(field.type) ? '' : '@sm:col-span-2'}>
              <FieldRow
                field={field}
                values={values}
                onChange={onChange}
                error={errors[field.key]}
                disabled={disabled}
              />
            </div>
          ));

        return group || ungroupedTitle ? (
          <PanelSection
            key={group}
            title={group ? (labels.get(group) ?? '') : (ungroupedTitle ?? '')}
            nested
          >
            <FieldGrid>{rows}</FieldGrid>
          </PanelSection>
        ) : (
          <FieldGrid key="">{rows}</FieldGrid>
        );
      })}
    </div>
  );
};
