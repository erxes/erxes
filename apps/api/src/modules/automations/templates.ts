import { TZDate } from '@date-fns/tz';
import { eventMoneySpec, formatMinorAmount } from '@erxes/core-contract';
import { valueAt } from './conditions';

const WHOLE = /^\{\{\s*([^{}]+?)\s*\}\}$/;
const PART = /\{\{\s*([^{}]+?)\s*\}\}/g;
const ALLOWED_ROOTS = new Set(['event', 'subject', 'steps', 'run']);

const ownValue = (context: Record<string, unknown>, path: string) =>
  ALLOWED_ROOTS.has(path.split('.')[0] ?? '') ? valueAt(context, path) : undefined;

const REFERENCE = '->';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const referenceOf = (path: string) => {
  const [idPath = '', rest = ''] = path.split(REFERENCE);
  const [type = '', ...field] = rest.trim().split('.');

  return { idPath: idPath.trim(), type, field: field.join('.') };
};

export const referenceKey = (type: string, id: unknown) => `${type}:${String(id)}`;

const lookup = (context: Record<string, unknown>, path: string) => {
  if (!path.includes(REFERENCE)) return ownValue(context, path);

  const { idPath, type, field } = referenceOf(path);

  const record: unknown =
    context.refs instanceof Map
      ? context.refs.get(referenceKey(type, ownValue(context, idPath)))
      : undefined;

  return isRecord(record) ? valueAt(record, field) : undefined;
};

export const referencesIn = (value: unknown): string[] => {
  if (typeof value === 'string')
    return [...value.matchAll(PART)].flatMap((match) => {
      const path = (match[1] ?? '').split('|')[0]?.trim() ?? '';

      return path.includes(REFERENCE) ? [path] : [];
    });

  if (Array.isArray(value)) return value.flatMap(referencesIn);

  return value && typeof value === 'object' ? Object.values(value).flatMap(referencesIn) : [];
};

/** `name: "arg"` or `name: 3` or `name`. */
const parseFilter = (raw: string) => {
  const match = /^([a-z_]+)\s*(?::\s*(?:"([^"]*)"|'([^']*)'|(-?\d+(?:\.\d+)?)))?$/.exec(raw.trim());

  const name = match?.[1];

  if (!match || !name) return null;

  return {
    name,
    arg: match[2] ?? match[3] ?? (match[4] !== undefined ? Number(match[4]) : undefined),
  };
};

const asDate = (value: unknown) => {
  const date = value instanceof Date ? value : new Date(String(value));

  return Number.isNaN(date.getTime()) ? null : date;
};

const pad = (value: number) => String(value).padStart(2, '0');

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

const formatCalendarDate = (
  parts: { year: string; month: string; day: string; hour: string; minute: string },
  pattern: string,
) =>
  pattern
    .replace('YYYY', parts.year)
    .replace('MM', parts.month)
    .replace('DD', parts.day)
    .replace('HH', parts.hour)
    .replace('mm', parts.minute);

const formatDate = (date: Date, pattern: string, timeZone: string) => {
  const local = new TZDate(date, timeZone);

  return formatCalendarDate(
    {
      year: String(local.getFullYear()),
      month: pad(local.getMonth() + 1),
      day: pad(local.getDate()),
      hour: pad(local.getHours()),
      minute: pad(local.getMinutes()),
    },
    pattern,
  );
};

const payloadCurrency = (context: Record<string, unknown>, field = 'currency') => {
  const currency = valueAt(context, `event.payload.${field}`);

  return typeof currency === 'string' && currency.trim() ? currency.trim() : null;
};

type MoneyEscape = (formatted: string) => string;

const formatMoneyValue = (
  value: unknown,
  arg: string | number | undefined,
  context: Record<string, unknown>,
): string | null => {
  if (value === null || value === undefined || value === '') return null;

  const amount = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(amount)) return null;

  const currency = typeof arg === 'string' && arg.trim() ? arg : payloadCurrency(context);

  return formatMinorAmount(amount, currency);
};

/**
 * Filters a placeholder can apply, left to right. Only these: nothing is
 * ever evaluated as code.
 */
const FILTERS: Record<
  string,
  (
    value: unknown,
    arg: string | number | undefined,
    timeZone: string,
    context: Record<string, unknown>,
  ) => unknown
> = {
  default: (value, arg) =>
    value === undefined || value === null || value === '' ? (arg ?? '') : value,
  upper: (value) => (typeof value === 'string' ? value.toUpperCase() : value),
  lower: (value) => (typeof value === 'string' ? value.toLowerCase() : value),
  capitalize: (value) =>
    typeof value === 'string' && value ? value.charAt(0).toUpperCase() + value.slice(1) : value,
  trim: (value) => (typeof value === 'string' ? value.trim() : value),
  truncate: (value, arg) =>
    typeof value === 'string' && typeof arg === 'number' && value.length > arg
      ? `${value.slice(0, arg)}…`
      : value,
  number: (value) =>
    value === null || value === undefined || value === '' ? value : Number(value),
  round: (value, arg) => {
    const number = Number(value);
    const digits = typeof arg === 'number' ? arg : 0;

    return Number.isFinite(number) ? Number(number.toFixed(digits)) : value;
  },
  money: (value, arg, _timeZone, context) => formatMoneyValue(value, arg, context) ?? value,
  add_days: (value, arg) => {
    const date = asDate(value);

    return date ? new Date(date.getTime() + Number(arg ?? 0) * 86_400_000).toISOString() : value;
  },
  add_hours: (value, arg) => {
    const date = asDate(value);

    return date ? new Date(date.getTime() + Number(arg ?? 0) * 3_600_000).toISOString() : value;
  },
  date: (value, arg, timeZone) => {
    const pattern = typeof arg === 'string' ? arg : 'YYYY-MM-DD';

    if (typeof value === 'string') {
      const match = DATE_ONLY.exec(value.trim());

      if (match?.[1] && match[2] && match[3]) {
        return formatCalendarDate(
          { year: match[1], month: match[2], day: match[3], hour: '00', minute: '00' },
          pattern,
        );
      }
    }

    const date = asDate(value);

    return date ? formatDate(date, pattern, timeZone) : value;
  },
  join: (value, arg) =>
    Array.isArray(value) ? value.join(typeof arg === 'string' ? arg : ', ') : value,
  count: (value) =>
    Array.isArray(value) ? value.length : value === undefined || value === null ? 0 : 1,
  first: (value) => {
    if (!Array.isArray(value)) return value;

    const items: unknown[] = value;

    return items[0];
  },
  json: (value) => JSON.stringify(value),
};

const PASSTHROUGH_FILTERS = new Set(['default']);
const PAYLOAD_PREFIX = 'event.payload.';

/** `subject.firstName | default: "there" | upper` → its value and applied filters. */
const evaluateDetailed = (
  expression: string,
  context: Record<string, unknown>,
  timeZone: string,
) => {
  const [path = '', ...filters] = expression.split('|');
  const name = path.trim();
  const applied: string[] = [];
  let moneyFormatted = false;
  // `now` is the moment the step runs.
  let value: unknown = name === 'now' ? new Date().toISOString() : lookup(context, name);

  for (const raw of filters) {
    const filter = parseFilter(raw);
    const apply = filter ? FILTERS[filter.name] : undefined;

    if (!filter || !apply) throw new Error(`Unknown filter "${raw.trim()}" in {{${expression}}}`);

    applied.push(filter.name);

    if (filter.name === 'money') {
      const formatted = formatMoneyValue(value, filter.arg, context);

      if (formatted !== null) {
        value = formatted;
        moneyFormatted = true;
      }
    } else {
      value = apply(value, filter.arg, timeZone, context);
    }
  }

  return { name, value, applied, moneyFormatted };
};

const formatEventMoney = (name: string, amount: number, context: Record<string, unknown>) => {
  if (!name.startsWith(PAYLOAD_PREFIX) || !Number.isFinite(amount)) return null;

  const eventType = valueAt(context, 'event.type');

  if (typeof eventType !== 'string') return null;

  const spec = eventMoneySpec(eventType, name.slice(PAYLOAD_PREFIX.length));

  if (!spec) return null;

  const currency =
    'currency' in spec ? spec.currency : payloadCurrency(context, spec.currencyField);

  return formatMinorAmount(amount, currency);
};

export const expressionText = (
  expression: string,
  context: Record<string, unknown>,
  timeZone = 'UTC',
  { formatMoney = true, escapeMoney }: { formatMoney?: boolean; escapeMoney?: MoneyEscape } = {},
) => {
  const {
    name,
    value: found,
    applied,
    moneyFormatted,
  } = evaluateDetailed(expression, context, timeZone);

  if (found === undefined || found === null) return '';

  const finalize = (text: string, formatted: boolean) =>
    formatted && formatMoney && escapeMoney ? escapeMoney(text) : text;

  if (typeof found === 'string') return finalize(found, moneyFormatted);

  if (
    formatMoney &&
    typeof found === 'number' &&
    applied.every((filter) => PASSTHROUGH_FILTERS.has(filter))
  ) {
    const formatted = formatEventMoney(name, found, context);

    if (formatted !== null) return finalize(formatted, true);
  }

  const text =
    typeof found === 'number' || typeof found === 'boolean' ? String(found) : JSON.stringify(found);

  return finalize(text, moneyFormatted);
};

const URL_BREAK = /[\s<>"'`|]/g;
const URL_START = /(?:^|[^a-z0-9+.-])(?:https?:\/\/|mailto:|tel:)/i;

/** Updates whether the end of `text` sits inside an inline URL span. */
export const advanceUrlState = (inUrl: boolean, text: string): boolean => {
  if (!text) return inUrl;

  let lastBreak = -1;

  for (const match of text.matchAll(URL_BREAK)) lastBreak = match.index;

  if (lastBreak === -1) return inUrl || URL_START.test(text);

  return URL_START.test(text.slice(lastBreak + 1));
};

export const replaceExpressions = (value: string, fill: (expression: string) => string) =>
  value.replace(PART, (_match, expression: string) => fill(expression));

/**
 * Replaces placeholders in human-readable text, tokenizing complete `{{...}}` placeholders first
 * so URL-valued filter arguments stay intact while placeholders inside actual URLs receive `'attr'`.
 */
export const replaceTextExpressions = (
  value: string,
  fill: (expression: string, kind: 'text' | 'attr') => string,
  continuesUrl = false,
): { text: string; inUrl: boolean } => {
  let inUrl = continuesUrl;
  let offset = 0;
  let output = '';

  for (const match of value.matchAll(PART)) {
    const literal = value.slice(offset, match.index);

    output += literal;
    inUrl = advanceUrlState(inUrl, literal);

    const filled = fill(match[1] ?? '', inUrl ? 'attr' : 'text');

    output += filled;
    inUrl = advanceUrlState(inUrl, filled);
    offset = match.index + match[0].length;
  }

  const tail = value.slice(offset);

  output += tail;
  inUrl = advanceUrlState(inUrl, tail);

  return { text: output, inUrl };
};

/** Renders a human-readable string, formatting prose outside inline URLs. */
export const renderText = (
  value: string,
  context: Record<string, unknown>,
  timeZone = 'UTC',
  { escapeMoney }: { escapeMoney?: MoneyEscape } = {},
) =>
  replaceTextExpressions(value, (expression, kind) =>
    expressionText(expression, context, timeZone, {
      formatMoney: kind === 'text',
      escapeMoney: kind === 'text' ? escapeMoney : undefined,
    }),
  ).text;

/**
 * Fills `{{path | filter}}` placeholders from the run's context. A string that
 * is only one placeholder becomes that value as it is (a number stays a
 * number, a list a list); inside text, values are written out; missing ones
 * are empty.
 */
export const render = (
  value: unknown,
  context: Record<string, unknown>,
  timeZone = 'UTC',
): unknown => {
  if (typeof value === 'string') {
    const whole = WHOLE.exec(value)?.[1];

    if (whole) return evaluateDetailed(whole, context, timeZone).value ?? null;

    return replaceExpressions(value, (expression) =>
      expressionText(expression, context, timeZone, { formatMoney: false }),
    );
  }

  if (Array.isArray(value)) return value.map((item) => render(item, context, timeZone));

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, render(item, context, timeZone)]),
    );
  }

  return value;
};
