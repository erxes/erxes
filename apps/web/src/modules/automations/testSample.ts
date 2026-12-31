import type {
  AutomationTrigger,
  ConditionGroup,
  ConditionRule,
  DataField,
} from '@erxes/core-contract';
import { safeCurrencyDigits } from '@erxes/core-contract';
import { z } from 'zod';
import {
  currencyPathsOf,
  heldRecord,
  setAt,
  type TestPayload,
  valueAt,
  withKeys,
} from './testData';

const JsonRecord = z.record(z.string(), z.unknown());

export type ParsedJson =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; error: string };

/** Parses a JSON string and verifies it is a plain object (not an array or primitive). */
export const parseJsonObject = (raw: string): ParsedJson => {
  try {
    const parsed: unknown = JSON.parse(raw);
    const checked = JsonRecord.safeParse(parsed);

    if (!checked.success || Array.isArray(parsed)) {
      return { ok: false, error: 'Expected a JSON object' };
    }

    return { ok: true, value: checked.data };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Invalid JSON' };
  }
};

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

type SampleField = NonNullable<DataField['items']>[number] & Partial<DataField>;

type SampleWords = { currency: string; labelOf: (label: string) => string };

const sampleForField = (field: SampleField, words: SampleWords): unknown => {
  // Only a real record's id can stand here: the form picks one.
  if (field.type === 'list' && field.pickFrom) return [];

  if (field.refersTo || field.pickFrom || field.recordType || field.type === 'member') return null;

  if (field.options) return field.options[0];

  if (field.money) {
    const code = 'currency' in field.money ? field.money.currency : words.currency;

    return 10_000 * 10 ** safeCurrencyDigits(code);
  }

  if (field.items)
    return [withKeys(field.items.map((item) => [item.key, sampleForField(item, words)]))];

  switch (field.type) {
    case 'number':
      return 1;
    case 'boolean':
      return true;
    case 'date':
      return '2026-01-15';
    case 'list':
    case 'tags':
      return [];
    default:
      return words.labelOf(field.label);
  }
};

const isGroup = (entry: ConditionRule | ConditionGroup): entry is ConditionGroup =>
  'rules' in entry;

const collectRules = (group: ConditionGroup | undefined): ConditionRule[] => {
  if (!group) return [];

  return group.rules.flatMap((entry) => (isGroup(entry) ? collectRules(entry) : [entry]));
};

const valueForRule = (rule: ConditionRule, current: unknown): { set: boolean; value: unknown } => {
  switch (rule.op) {
    case 'eq':
    case 'gte':
    case 'lte':
    case 'starts_with':
      return rule.value !== undefined ? { set: true, value: rule.value } : { set: false, value: 0 };
    case 'contains': {
      // The one operator that names an entry of a list; the others compare the whole value.
      const entries: unknown[] | null = Array.isArray(current) ? current : null;

      return rule.value !== undefined
        ? { set: true, value: entries ? [...entries, rule.value] : rule.value }
        : { set: false, value: 0 };
    }

    case 'gt':
      return typeof rule.value === 'number'
        ? { set: true, value: rule.value + 1 }
        : { set: false, value: 0 };
    case 'lt':
      return typeof rule.value === 'number'
        ? { set: true, value: rule.value - 1 }
        : { set: false, value: 0 };
    case 'in':
      return Array.isArray(rule.value) && rule.value.length > 0
        ? { set: true, value: rule.value[0] }
        : { set: false, value: 0 };
    case 'neq':
      if (current !== rule.value) return { set: false, value: 0 };

      if (typeof rule.value === 'number') return { set: true, value: rule.value + 1 };

      if (typeof rule.value === 'boolean') return { set: true, value: !rule.value };

      return { set: true, value: 'other' };
    case 'not_exists':
      return { set: true, value: null };
    case 'exists':
      return current === undefined || current === null || current === ''
        ? { set: true, value: 'sample' }
        : { set: false, value: 0 };
    default:
      return { set: false, value: 0 };
  }
};

const withConditions = (
  payload: TestPayload,
  conditions: ConditionGroup | undefined,
  prefix: string,
) =>
  collectRules(conditions).reduce((current, rule) => {
    const path = rule.path.startsWith(prefix)
      ? rule.path.slice(prefix.length).split('.').filter(Boolean)
      : [];

    if (!path.length || path.some((key) => UNSAFE_KEYS.has(key))) return current;

    const next = valueForRule(rule, valueAt(current, path));

    return next.set ? setAt(current, path, next.value) : current;
  }, payload);

/**
 * Synthesizes an editable sample payload for an event or app trigger from its catalog fields
 * and `Only if` conditions so dry runs can be exercised before any real event has occurred.
 * Amounts are in `currency`, the organisation's, and texts read as their field's label.
 */
export const synthesizeTriggerPayload = (
  trigger: AutomationTrigger,
  fields: readonly DataField[],
  words: SampleWords,
): TestPayload => {
  const currencyKeys = currencyPathsOf(fields);

  const records = new Set(fields.map(heldRecord));

  const payload = fields.reduce<TestPayload>((current, field) => {
    const path = field.key.split('.');
    const parent = path.slice(0, -1);

    if (records.has(parent.join('.'))) return setAt(current, parent, null);

    return setAt(
      current,
      path,
      currencyKeys.has(field.key) ? words.currency : sampleForField(field, words),
    );
  }, {});

  return withConditions(
    payload,
    'conditions' in trigger ? trigger.conditions : undefined,
    'event.payload.',
  );
};

/** Synthesizes an editable webhook test request `{ method, body, query }` from trigger settings. */
export const synthesizeWebhookPayload = (
  trigger: Extract<AutomationTrigger, { kind: 'webhook' }>,
): TestPayload => {
  const lookup = trigger.subject;
  const request: TestPayload = { method: 'POST', body: {}, query: {} };

  const found = lookup
    ? setAt(
        request,
        lookup.field.split('.'),
        lookup.by === 'primaryEmail' ? 'sample@example.com' : 'sample',
      )
    : request;

  return withConditions(found, trigger.conditions, 'event.payload.');
};

const canonical = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonical);

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .toSorted(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonical(item)]),
    );
  }

  return value;
};

/** Stable identity for a trigger's event stream (including app connection and params). */
export const triggerIdentity = (trigger: AutomationTrigger) => {
  if (trigger.kind === 'event') return `event:${trigger.event}`;

  if (trigger.kind === 'app') {
    return `app:${trigger.app}:${trigger.trigger}:${trigger.connectionId}:${JSON.stringify(canonical(trigger.params))}`;
  }

  return trigger.kind;
};
