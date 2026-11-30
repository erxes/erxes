import { PluginRecordType } from '@erxes/core-contract';
import type { TPanelRecordType, TRecordDataFields } from 'erxes-ui';
import { z } from 'zod';
import type { LoadedPlugin } from './types';

/** A panel record type's Data Extensions fields, which the plugin keeps the values of. */
export interface PluginDataFields {
  /** The plugin's `name`, for its words and its settings link. */
  plugin: string;
  /**
   * The record types its fields are defined on, `<plugin>.<type>`: the one `dataFields.type`
   * names, or its list, of which `dataFields.typeOf` picks one per record.
   */
  types: [PluginRecordType, ...PluginRecordType[]];
  dataFields: TRecordDataFields;
}

/** One record type with Data Extensions fields a plugin keeps the values of. */
export interface PluginDataFieldsType extends Omit<PluginDataFields, 'types'> {
  /** The record type its fields are defined on, `<plugin>.<type>`. */
  type: PluginRecordType;
}

const Types = z.tuple([PluginRecordType], PluginRecordType);

/** The panel record type's `dataFields` with its types parsed, or null when it has none. */
export const dataFieldsOf = (
  plugin: string,
  recordType: TPanelRecordType,
): PluginDataFields | null => {
  const { dataFields } = recordType;
  const types = Types.safeParse([dataFields?.type ?? []].flat());

  return dataFields && types.success ? { plugin, types: types.data, dataFields } : null;
};

/** Every record type with fields among `plugins`' panel types, in their configs' order. */
export const pluginDataFieldsTypes = (plugins: LoadedPlugin[]): PluginDataFieldsType[] =>
  plugins.flatMap(({ config }) =>
    config.recordTypes.flatMap((recordType) => {
      const fields = dataFieldsOf(config.name, recordType);

      if (!fields) return [];

      const { plugin, types, dataFields } = fields;

      return types.map((type) => ({ plugin, type, dataFields }));
    }),
  );
