import type { AutomationDefinition, ConditionGroup, ConditionRule } from '@erxes/core-contract';
import { z } from 'zod';
import { zonedDate } from '~/lib/orgTime';

/** A value at a dotted path (`subject.data.plan`), or undefined. */
export const valueAt = (context: Record<string, unknown>, path: string): unknown =>
  path.split('.').reduce<unknown>((current, key) => {
    if (current === null || current === undefined) return undefined;

    if (Array.isArray(current) && /^\d+$/.test(key)) return current[Number(key)];

    // Own properties only: a path never reaches a prototype (`__proto__`, `constructor`).
    return typeof current === 'object'
      ? Object.getOwnPropertyDescriptor(current, key)?.value
      : undefined;
  }, context);

const isEmpty = (value: unknown) =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

const asNumber = (value: unknown) => {
  if (typeof value === 'number') return value;

  if (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value)))
    return Number(value);

  if (typeof value === 'string' && !Number.isNaN(Date.parse(value))) return Date.parse(value);

  return Number.NaN;
};

const same = (a: unknown, b: unknown) =>
  typeof a === 'string' && typeof b === 'string'
    ? a.toLowerCase() === b.toLowerCase()
    : JSON.stringify(a) === JSON.stringify(b);

const DAY = 86_400_000;

/** `{ amount, unit }` → milliseconds (months as 30 days, like the SQL side's calendar months near enough for "in the last 3 months"). */
const Span = z.object({ amount: z.number().min(0), unit: z.string().optional() });

const span = (value: unknown) => {
  const parsed = Span.safeParse(value);

  if (!parsed.success) return Number.NaN;

  const { amount, unit } = parsed.data;

  return amount * (unit === 'months' ? 30 * DAY : unit === 'weeks' ? 7 * DAY : DAY);
};

const asTime = (value: unknown) =>
  typeof value === 'string' || value instanceof Date ? new Date(value).getTime() : Number.NaN;

/** Days until the next time this date's day and month come round (0 = today on `timeZone`'s clock). */
export const daysToAnniversary = (value: unknown, now = new Date(), timeZone = 'UTC'): number => {
  const date = new Date(asTime(value));

  if (Number.isNaN(date.getTime())) return Number.NaN;

  const localNow = zonedDate(now, timeZone);
  const today = Date.UTC(localNow.year, localNow.month - 1, localNow.day);

  const next = (year: number) => {
    // 29 February falls on 28 February in other years.
    const day = Math.min(
      date.getUTCDate(),
      new Date(Date.UTC(year, date.getUTCMonth() + 1, 0)).getUTCDate(),
    );

    return Date.UTC(year, date.getUTCMonth(), day);
  };

  const thisYear = next(localNow.year);

  return Math.round(((thisYear >= today ? thisYear : next(localNow.year + 1)) - today) / DAY);
};

/** One rule. Text comparisons ignore case; numbers and dates compare by value. Never runs code. */
export const evaluateRule = (
  rule: ConditionRule,
  context: Record<string, unknown>,
  timeZone = 'UTC',
): boolean => {
  const actual = valueAt(context, rule.path);
  const expected = rule.value;

  switch (rule.op) {
    case 'exists':
      return !isEmpty(actual);
    case 'not_exists':
      return isEmpty(actual);
    case 'eq':
      return same(actual, expected);
    case 'neq':
      return !same(actual, expected);
    case 'gt':
      return asNumber(actual) > asNumber(expected);
    case 'gte':
      return asNumber(actual) >= asNumber(expected);
    case 'lt':
      return asNumber(actual) < asNumber(expected);
    case 'lte':
      return asNumber(actual) <= asNumber(expected);
    case 'contains':
      return Array.isArray(actual)
        ? actual.some((item) => same(item, expected))
        : typeof actual === 'string' &&
            typeof expected === 'string' &&
            actual.toLowerCase().includes(expected.toLowerCase());
    case 'not_contains':
      return !evaluateRule({ ...rule, op: 'contains' }, context);
    case 'starts_with':
      return (
        typeof actual === 'string' &&
        typeof expected === 'string' &&
        actual.toLowerCase().startsWith(expected.toLowerCase())
      );
    case 'in':
      return Array.isArray(expected) && expected.some((item) => same(actual, item));
    case 'not_in':
      return !(Array.isArray(expected) && expected.some((item) => same(actual, item)));
    case 'within_last': {
      const at = asTime(actual);

      return at <= Date.now() && at >= Date.now() - span(expected);
    }

    case 'more_than_ago':
      return asTime(actual) < Date.now() - span(expected);
    case 'within_next': {
      const at = asTime(actual);

      return at >= Date.now() && at <= Date.now() + span(expected);
    }

    case 'anniversary_within':
      return daysToAnniversary(actual, new Date(), timeZone) <= span(expected) / DAY;
    default:
      return false;
  }
};

/** Rules on `from` read `to` instead. */
const renamePath = (group: ConditionGroup, from: string, to: string): ConditionGroup => ({
  ...group,
  rules: group.rules.map((rule) =>
    'match' in rule
      ? renamePath(rule, from, to)
      : rule.path === from
        ? { ...rule, path: to }
        : rule,
  ),
});

type DateTrigger = Extract<AutomationDefinition['trigger'], { kind: 'date' }>;

/**
 * A date trigger's conditions. Its event's `date` is each record's own date field
 * (`subject.birthDate`, `subject.data.<key>`), so rules on it read that field: one condition for
 * all the records a firing goes through.
 */
export const dateConditions = (trigger: DateTrigger) =>
  trigger.conditions &&
  renamePath(trigger.conditions, 'event.payload.date', `subject.${trigger.field}`);

export const triggerConditions = (trigger: AutomationDefinition['trigger']) => {
  switch (trigger.kind) {
    case 'event':
    case 'webhook':
    case 'app':
      return trigger.conditions;
    case 'date':
      return dateConditions(trigger);
    case 'schedule':
    case 'manual':
      return trigger.audience?.conditions;
  }
};

export const evaluateGroup = (
  group: ConditionGroup | undefined,
  context: Record<string, unknown>,
  timeZone = 'UTC',
): boolean => {
  if (!group || !group.rules.length) return true;

  const results = group.rules.map((rule) =>
    'match' in rule
      ? evaluateGroup(rule, context, timeZone)
      : evaluateRule(rule, context, timeZone),
  );

  return group.match === 'all' ? results.every(Boolean) : results.some(Boolean);
};
