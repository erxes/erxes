import {
  AUTOMATION_FIELD_TYPES,
  CORE_PICK_LISTS,
  CORE_RECORD_REFERENCES,
} from '@erxes/core-db/enums';
import { z } from 'zod';
import type { DataField } from './automationRuns';

export const keyLabel = (key: string) => {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replaceAll(/[_.]/g, ' ')
    .toLowerCase();

  return words.charAt(0).toUpperCase() + words.slice(1);
};

const unwrapped = (schema: z.core.$ZodType): z.core.$ZodType =>
  schema instanceof z.ZodOptional ||
  schema instanceof z.ZodNullable ||
  schema instanceof z.ZodDefault
    ? unwrapped(schema.unwrap())
    : schema;

const fieldType = (schema: z.core.$ZodType): DataField['type'] | null => {
  if (schema instanceof z.ZodNumber) return 'number';

  if (schema instanceof z.ZodBoolean) return 'boolean';

  if (schema instanceof z.ZodArray) return 'list';

  return schema instanceof z.ZodString || schema instanceof z.ZodEnum ? 'text' : null;
};

const FieldType = z.enum(AUTOMATION_FIELD_TYPES);

const RecordType = z.string().min(1);

const RefersTo = z.enum(CORE_RECORD_REFERENCES);

const PickFrom = z.enum(CORE_PICK_LISTS);

/** Where a minor-unit money payload field gets its currency: from a payload path or a fixed code. */
export const MoneySpec = z.union([
  z.object({ currencyField: z.string().min(1) }),
  z.object({ currency: z.string().min(1) }),
]);

export type MoneySpec = z.infer<typeof MoneySpec>;

const readMoneyMeta = (schema: z.core.$ZodType): MoneySpec | null => {
  const direct = MoneySpec.safeParse(z.globalRegistry.get(schema)?.money);

  if (direct.success) return direct.data;

  const inner = unwrapped(schema);

  if (inner === schema) return null;

  return MoneySpec.safeParse(z.globalRegistry.get(inner)?.money).data ?? null;
};

/**
 * Resolves a dot path inside an event payload schema (including numeric array indices such as
 * `lines.0.unitPrice`) to its minor-unit money metadata, or null if the path is not money.
 */
export const moneySpecAt = (payload: z.ZodObject, path: string): MoneySpec | null => {
  const segments = path.split('.').filter(Boolean);

  if (!segments.length) return null;

  let current: z.core.$ZodType = payload;

  for (const segment of segments) {
    const inner = unwrapped(current);

    if (inner instanceof z.ZodObject) {
      const next = Object.entries<z.core.$ZodType>(inner.shape).find(
        ([key]) => key === segment,
      )?.[1];

      if (!next) return null;

      current = next;
      continue;
    }

    if (inner instanceof z.ZodArray && /^\d+$/.test(segment)) {
      current = inner.element;
      continue;
    }

    return null;
  }

  return readMoneyMeta(current);
};

/** How a value is filled in: an amount's currency, an enum's choices. */
const valueHints = (value: z.core.$ZodType): Pick<DataField, 'money' | 'options'> => {
  const money = readMoneyMeta(value);
  const inner = unwrapped(value);

  return {
    ...(money && { money }),
    ...(inner instanceof z.ZodEnum && { options: inner.options.map(String) }),
  };
};

const MAX_PATH_KEYS = 4;

/** The titled fields of a list's objects: the columns an email's table of it shows. */
const itemFields = (list: z.core.$ZodType): DataField['items'] => {
  const item = list instanceof z.ZodArray ? unwrapped(list.element) : null;

  if (!(item instanceof z.ZodObject)) return undefined;

  const items = Object.entries<z.core.$ZodType>(item.shape).flatMap(([key, value]) => {
    const label = z.globalRegistry.get(value)?.title;
    const type = fieldType(unwrapped(value));

    return label && type ? [{ key, label, type, ...valueHints(value) }] : [];
  });

  return items.length ? items : undefined;
};

export const payloadFields = (payload: z.ZodObject, prefix = ''): DataField[] =>
  Object.entries<z.core.$ZodType>(payload.shape).flatMap(([name, value]) => {
    const key = `${prefix}${name}`;
    const inner = unwrapped(value);

    if (inner instanceof z.ZodObject)
      return key.split('.').length < MAX_PATH_KEYS ? payloadFields(inner, `${key}.`) : [];

    const meta = z.globalRegistry.get(value);
    const type = FieldType.safeParse(meta?.fieldType).data ?? fieldType(inner);
    const recordType = RecordType.safeParse(meta?.recordType).data;
    const refersTo = RefersTo.safeParse(meta?.refersTo).data;
    const pickFrom = PickFrom.safeParse(meta?.pickFrom).data;
    const items = itemFields(inner);

    return type
      ? [
          {
            key,
            label: meta?.title ?? keyLabel(key),
            type,
            ...(recordType && { recordType }),
            ...(refersTo && { refersTo }),
            ...(pickFrom && { pickFrom }),
            ...valueHints(value),
            ...(items && { items }),
          },
        ]
      : [];
  });

export const learnsPayload = (payload: z.ZodObject) =>
  Object.values<z.core.$ZodType>(payload.shape).some(
    (value) => unwrapped(value) instanceof z.ZodRecord,
  );
