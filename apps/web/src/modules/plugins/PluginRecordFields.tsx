import type { AppliesTo, DataExtensionField, DataExtensionValues } from '@erxes/core-contract';
import { type UseQueryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { ScrollArea, type TDataValue, type TRecordDataFields } from 'erxes-ui';
import type { ReactNode } from 'react';
import { QueryState } from '~/components/QueryState';
import { useFields } from '~/modules/dataExtensions/dataQueries';
import { RecordFields } from '~/modules/dataExtensions/values/RecordFields';
import type { PluginDataFields } from './pluginDataFields';

/** What `options` reads, before `children` show: the record's type, or what it is in. */
const Loaded = <T,>({
  options,
  children,
}: {
  options: UseQueryOptions<T>;
  children: (data: T) => ReactNode;
}) => {
  const query = useQuery(options);

  return <QueryState query={query}>{children}</QueryState>;
};

/** A plugin's values by field id as the form's, by key: every field, null where none is kept. */
const byKey = (
  fields: DataExtensionField[],
  values: Record<string, TDataValue>,
): DataExtensionValues =>
  Object.fromEntries(fields.map((field) => [field.key, values[field.id] ?? null]));

/** The form's changes by key as the plugin's patch, by field id. */
const byId = (fields: DataExtensionField[], changes: DataExtensionValues) =>
  Object.fromEntries(
    fields.flatMap((field) =>
      Object.hasOwn(changes, field.key) ? [[field.id, changes[field.key] ?? null]] : [],
    ),
  );

/** The record's fields of one record type, with its values. */
const TypeFields = ({
  type,
  dataFields,
  contentId,
}: {
  type: string;
  dataFields: TRecordDataFields;
  contentId: string;
}) => {
  const client = useQueryClient();
  const { values, save, appliesTo } = dataFields;
  const query = useQuery(values(contentId));
  const { fields } = useFields(type);

  const fieldsOf = (data: Record<string, TDataValue>, record?: AppliesTo) => (
    <RecordFields
      recordType={type}
      values={byKey(fields, data)}
      appliesTo={record}
      save={async (changes) => {
        await save(contentId, byId(fields, changes));
        await client.invalidateQueries({ queryKey: values(contentId).queryKey });
      }}
    />
  );

  return (
    <QueryState query={query}>
      {(data) =>
        appliesTo ? (
          <Loaded options={appliesTo(contentId)}>{(record) => fieldsOf(data, record)}</Loaded>
        ) : (
          fieldsOf(data)
        )
      }
    </QueryState>
  );
};

/**
 * A plugin record's Data Extensions fields, as its Fields tab: core's editors on the values the
 * plugin keeps in its records' `custom_fields`. A change goes to the plugin's `save` (which
 * checks it with `dataValues.check`), then its values are read again. A type with `limits`
 * shows only the groups that apply to the record. With a list of types, the record's own
 * (`typeOf`) gives the fields, and a type the list lacks shows none.
 */
export const PluginRecordFields = ({
  fields,
  contentId,
}: {
  fields: PluginDataFields;
  contentId: string;
}) => {
  const { types, dataFields } = fields;

  const fieldsOf = (type: string) =>
    types.some((entry) => entry === type) && (
      <TypeFields key={type} type={type} dataFields={dataFields} contentId={contentId} />
    );

  return (
    <ScrollArea className="flex-1 min-h-0" fitWidth>
      <div className="p-3">
        {dataFields.typeOf ? (
          <Loaded options={dataFields.typeOf(contentId)}>{fieldsOf}</Loaded>
        ) : (
          fieldsOf(types[0])
        )}
      </div>
    </ScrollArea>
  );
};
