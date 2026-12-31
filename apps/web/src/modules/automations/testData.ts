import {
  type DataField,
  formatMinorAmount,
  keyLabel,
  type MoneySpec,
  type TestEvent,
} from '@erxes/core-contract';
import { isObject } from './builder/jsonModel';
import type { FieldInfo } from './builder/useAutomationFields';

/*
 * An event's payload as the values a person reads and edits: each one's label, kind and path,
 * from what the trigger declares and what the payload holds.
 */

type Path = readonly string[];

export type TestPayload = Record<string, unknown>;

export type TestField = {
  path: Path;
  /** The path as one string. */
  id: string;
  label: string;
  kind:
    | 'text'
    | 'choice'
    | 'number'
    | 'money'
    | 'boolean'
    | 'date'
    | 'currency'
    | 'record'
    | 'list';
  value: unknown;
  /** What the trigger declares about it. */
  known?: FieldInfo;
  /** The payload holds the entry picked whole, not only its id. */
  whole?: boolean;
  /** The code `money` is in. */
  currency?: string;
};

const PAYLOAD = 'event.payload.';

const DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}\S*)?$/;

/** 31 February parses, `99:99` doesn't: what can't be shown as a date stays text. */
const isDate = (text: string) => DATE.test(text) && !Number.isNaN(Date.parse(text));

const ID_KEY = /(^|_)ids?$|Ids?$|ID$/;

const NAME_KEY = /(name|title|label|subject|description|message|text|body|email|address)$/i;

const isId = ({ path, kind }: TestField) => kind !== 'record' && ID_KEY.test(path.at(-1) ?? '');

/** Whether it is a code only programs read: an id, or the kind of record an id beside it names. */
const isCode = (field: TestField, ids: ReadonlySet<string>) =>
  isId(field) || (field.id.endsWith('Type') && ids.has(`${field.id.slice(0, -'Type'.length)}Id`));

export const hasValue = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.length > 0;

  if (isObject(value)) return Object.values(value).some(hasValue);

  return value !== null && value !== undefined && value !== '';
};

export const valueAt = (target: unknown, path: Path): unknown =>
  path.reduce<unknown>((value, key) => {
    if (Array.isArray(value)) return value[Number(key)];

    return isObject(value) && Object.hasOwn(value, key) ? value[key] : undefined;
  }, target);

/** As long as a path may grow a list: a condition can name any index. */
const MAX_ITEMS = 1000;

const replaced = (target: unknown, [key, ...rest]: Path, value: unknown): unknown => {
  if (key === undefined) return value;

  if (Array.isArray(target)) {
    const items: unknown[] = target;
    const at = Number(key);

    if (!Number.isInteger(at) || at < 0 || at >= Math.max(items.length, MAX_ITEMS)) return items;

    return Array.from({ length: Math.max(items.length, at + 1) }, (_, index) =>
      index === at ? replaced(items[index], rest, value) : (items[index] ?? null),
    );
  }

  return {
    ...(isObject(target) ? target : {}),
    [key]: replaced(valueAt(target, [key]), rest, value),
  };
};

/** The payload with `value` at `path`; what the path lacks on the way is added. */
export const setAt = (payload: TestPayload, path: Path, value: unknown): TestPayload => {
  const next = replaced(payload, path, value);

  return isObject(next) ? next : payload;
};

/** `base` with each value at its declared key, which may be dotted (`detail.quantity`). */
export const withKeys = (
  entries: readonly (readonly [string, unknown])[],
  base: TestPayload = {},
) => entries.reduce((item, [key, value]) => setAt(item, key.split('.'), value), base);

const leaves = (value: unknown, path: Path): Path[] =>
  isObject(value)
    ? Object.entries(value).flatMap(([key, item]) => leaves(item, [...path, key]))
    : [path];

const currencyOf = (payload: TestPayload, money: MoneySpec) => {
  if ('currency' in money) return money.currency;

  const code = valueAt(payload, money.currencyField.split('.'));

  return typeof code === 'string' ? code : '';
};

const KIND_OF_TYPE: Partial<Record<FieldInfo['type'], TestField['kind']>> = {
  number: 'number',
  boolean: 'boolean',
  date: 'date',
  list: 'list',
};

const kindOf = (value: unknown, known: FieldInfo | undefined): TestField['kind'] => {
  if (
    known?.type === 'member' ||
    known?.type === 'tags' ||
    known?.refersTo ||
    known?.pickFrom ||
    (known?.recordType && known.source)
  )
    return 'record';

  if (Array.isArray(value)) return 'list';

  if (known?.options) return 'choice';

  if (typeof value === 'number') return 'number';

  if (typeof value === 'boolean') return 'boolean';

  if (typeof value === 'string' && isDate(value)) return 'date';

  return (!hasValue(value) && known && KIND_OF_TYPE[known.type]) || 'text';
};

/** Where the payload holds a picked entry whole (`from.id`, `from.name`, …): one value to a person. */
export const heldRecord = ({ key, pickFrom }: Pick<DataField, 'key' | 'pickFrom'>) =>
  pickFrom && key.endsWith('.id') ? key.slice(0, -'.id'.length) : null;

/** The values under `at`, the declared ones first. A null the trigger doesn't declare is left out. */
const fieldsAt = (
  payload: TestPayload,
  known: ReadonlyMap<string, FieldInfo>,
  at: Path,
  currencyPaths: ReadonlySet<string>,
): TestField[] => {
  const root = valueAt(payload, at);

  const held = new Map(
    [...known].flatMap(([key, field]) => {
      const record = heldRecord({ key, pickFrom: field.pickFrom });

      return record ? [[record, field] as const] : [];
    }),
  );

  const paths = new Map(
    [...[...known.keys()].map((key) => key.split('.')), ...leaves(root, [])].map((path) => {
      const parent = path.slice(0, -1);
      const shown = held.has(parent.join('.')) ? parent : path;

      return [shown.join('.'), shown] as const;
    }),
  );

  return [...paths].flatMap(([key, path]) => {
    const value = valueAt(root, path);
    const record = held.get(key);
    const declared = record ?? known.get(key);

    if ((isObject(value) && !record) || (!declared && (value === null || value === undefined)))
      return [];

    const full = [...at, ...path];
    const kind = kindOf(value, declared);
    const isMoney = kind === 'number' && declared?.money;

    return {
      path: full,
      id: full.join('.'),
      label:
        (record ? known.get(`${key}.name`) : declared)?.label ??
        (path.length ? path : at.slice(-1)).map(keyLabel).join(' › '),
      kind: isMoney ? 'money' : currencyPaths.has(full.join('.')) ? 'currency' : kind,
      value,
      known: declared,
      ...(record && { whole: true }),
      ...(isMoney && { currency: currencyOf(payload, isMoney) }),
    };
  });
};

/** Where the declared amounts, in rows too, find their currency. */
export const currencyPathsOf = (known: readonly Pick<DataField, 'money' | 'items'>[]) =>
  new Set(
    known
      .flatMap((field) => [field.money, ...(field.items ?? []).map((item) => item.money)])
      .flatMap((money) => (money && 'currencyField' in money ? [money.currencyField] : [])),
  );

/** The payload's values; `at` reads one part of it (a webhook's `body`), which declares nothing. */
export const testFields = (
  payload: TestPayload,
  declared: readonly FieldInfo[],
  at: Path = [],
): TestField[] =>
  fieldsAt(
    payload,
    new Map(
      at.length ? [] : declared.map((field) => [field.path.slice(PAYLOAD.length), field] as const),
    ),
    at,
    currencyPathsOf(declared),
  );

/** Whether a list holds records, shown as rows of labelled values, rather than plain values. */
export const holdsRows = ({ value, known }: TestField) =>
  Boolean(known?.items) || (Array.isArray(value) && value.some(isObject));

/** One row's values: the columns the trigger declares, or all but ids where it declares none. */
export const rowFields = (payload: TestPayload, list: TestField, index: number): TestField[] => {
  const items = new Map(
    (list.known?.items ?? []).map(
      (item) => [item.key, { ...item, path: item.key, group: 'event' }] as const,
    ),
  );

  return fieldsAt(payload, items, [...list.path, String(index)], new Set()).filter(
    (field) => !isId(field) && (items.size === 0 || field.known !== undefined),
  );
};

const blankOf = (value: unknown): unknown => {
  if (typeof value === 'number') return 0;

  if (typeof value === 'boolean') return false;

  if (Array.isArray(value)) return [];

  if (isObject(value))
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, blankOf(item)]));

  return typeof value === 'string' ? '' : null;
};

const BLANK_OF_TYPE: Partial<Record<FieldInfo['type'], unknown>> = { number: 0, boolean: false };

/** An empty item shaped like the list's others, or like what the trigger declares. */
export const blankItem = ({ value, known }: TestField): unknown => {
  const first: unknown = Array.isArray(value) ? value[0] : undefined;

  if (!known?.items) return first === undefined ? '' : blankOf(first);

  return withKeys(
    known.items.map(({ key, type }) => [key, BLANK_OF_TYPE[type] ?? '']),
    isObject(first) ? Object.fromEntries(Object.keys(first).map((key) => [key, null])) : {},
  );
};

/** The payload paths a definition's conditions and steps read. */
export const usedPaths = (definition: unknown) =>
  [...JSON.stringify(definition).matchAll(/event\.payload\.([\w.*-]+)/g)].map(
    ([, path = '']) => path,
  );

/** How many values an example opens with when the automation reads none of them. */
const EXAMPLE_FIELDS = 8;

/**
 * What a person looks at (`main`): what the automation reads and what the real `event` came
 * with; an example, having no event, shows what the automation reads, or else its first few.
 * What it left empty waits in `more`, and a declared code shows only when the automation reads it:
 * nobody can type one, and JSON holds it. It never judges by the edited value, so a value stays put
 * while someone types.
 */
export const splitFields = (
  fields: TestField[],
  { event, used }: { event: TestPayload | undefined; used: readonly string[] },
) => {
  const isRead = ({ id }: TestField) =>
    used.some((path) => path === id || path.startsWith(`${id}.`));

  const ids = new Set(fields.map(({ id }) => id));
  const declared = fields.filter((field) => field.known && !isCode(field, ids));

  const shown = new Set(
    event
      ? declared.filter((field) => hasValue(valueAt(event, field.path)))
      : declared.some(isRead)
        ? []
        : declared.slice(0, EXAMPLE_FIELDS),
  );

  const isMain = (field: TestField) =>
    isRead(field) || shown.has(field) || (!field.known && !isCode(field, ids));

  return {
    main: fields.filter(isMain),
    more: fields.filter((field) => !isMain(field) && !(field.known && isCode(field, ids))),
  };
};

/** An amount as emails show it, with its code: 3300000 MNT → "33,000.00 MNT". */
export const amountText = (minor: number, currency: string | undefined) =>
  `${formatMinorAmount(minor, currency)} ${currency ?? ''}`.trim();

const isName = ({ kind, value, path }: TestField) =>
  kind === 'text' && hasValue(value) && NAME_KEY.test(path.at(-1) ?? '');

/** What an event was about, from its payload: its name or first line, then its amount. */
const payloadTitle = (
  payload: TestPayload,
  declared: readonly FieldInfo[],
  labelOf: (label: string) => string,
) => {
  const fields = testFields(payload, declared).filter(
    (field) => hasValue(field.value) && !isId(field),
  );

  const rows = fields.filter(holdsRows).flatMap((field) => rowFields(payload, field, 0));

  // What the trigger declares names an event better than whatever else came with it.
  const name = [
    ...fields.filter((field) => field.known),
    ...rows,
    ...fields.filter((field) => !field.known),
  ].find(isName);

  const money = fields.find((field) => field.kind === 'money');

  const parts = [
    ...(name ? [String(name.value)] : []),
    ...(typeof money?.value === 'number' ? [amountText(money.value, money.currency)] : []),
  ];

  if (parts.length) return parts.join(' · ');

  return fields
    .filter(({ kind }) => kind === 'text' || kind === 'number' || kind === 'choice')
    .slice(0, 2)
    .map(({ label, kind, value }) => {
      const text = String(value);

      return `${labelOf(label)}: ${kind === 'choice' ? labelOf(keyLabel(text)) : text}`;
    })
    .join(' · ');
};

/** A recent event as the picker names it: what it was about; the trigger's own name otherwise. */
export const describeTestEvent = (
  event: Pick<TestEvent, 'summary' | 'subjectName' | 'payload'>,
  declared: readonly FieldInfo[],
  { fallback, labelOf }: { fallback: string; labelOf: (label: string) => string },
) =>
  event.summary?.trim() ||
  event.subjectName?.trim() ||
  payloadTitle(event.payload, declared, labelOf) ||
  fallback;
