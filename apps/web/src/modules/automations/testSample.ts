import type {
  AutomationTrigger,
  ConditionGroup,
  ConditionRule,
  DataField,
  TestEvent,
} from '@erxes/core-contract';
import { z } from 'zod';

const JsonRecord = z.record(z.string(), z.unknown());

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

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

const setNested = (target: Record<string, unknown>, segments: string[], value: unknown) => {
  let cursor = target;

  for (let i = 0; i < segments.length; i += 1) {
    const key = segments[i];

    if (!key || UNSAFE_KEYS.has(key)) return;

    if (i === segments.length - 1) {
      cursor[key] = value;

      return;
    }

    const existing = cursor[key];
    const next = JsonRecord.safeParse(existing);

    if (next.success && !Array.isArray(existing)) {
      cursor[key] = next.data;
      cursor = next.data;
    } else {
      const created: Record<string, unknown> = {};

      cursor[key] = created;
      cursor = created;
    }
  }
};

const getNested = (target: Record<string, unknown>, segments: string[]): unknown => {
  let cursor: unknown = target;

  for (const key of segments) {
    const checked = JsonRecord.safeParse(cursor);

    if (!checked.success || Array.isArray(cursor) || UNSAFE_KEYS.has(key)) return undefined;

    cursor = checked.data[key];
  }

  return cursor;
};

const sampleForField = (field: DataField): unknown => {
  switch (field.type) {
    case 'number':
      return 100;
    case 'boolean':
      return true;
    case 'date':
      return '2026-01-15';
    case 'list':
    case 'tags':
      return [];
    default:
      return field.label;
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
    case 'contains':
    case 'starts_with':
      return rule.value !== undefined ? { set: true, value: rule.value } : { set: false, value: 0 };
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

const applyConditionRules = (
  target: Record<string, unknown>,
  conditions: ConditionGroup | undefined,
  prefix: string,
) => {
  for (const rule of collectRules(conditions)) {
    if (!rule.path.startsWith(prefix)) continue;

    const segments = rule.path.slice(prefix.length).split('.').filter(Boolean);

    if (!segments.length) continue;

    const next = valueForRule(rule, getNested(target, segments));

    if (next.set) setNested(target, segments, next.value);
  }
};

/**
 * Synthesizes an editable sample payload for an event or app trigger from its catalog fields
 * and `Only if` conditions so dry runs can be exercised before any real event has occurred.
 */
export const synthesizeTriggerPayload = (
  trigger: AutomationTrigger,
  fields: readonly DataField[],
): Record<string, unknown> => {
  const payload: Record<string, unknown> = {};

  for (const field of fields) {
    const segments = field.key.split('.').filter(Boolean);

    if (segments.length) setNested(payload, segments, sampleForField(field));
  }

  const conditions = 'conditions' in trigger ? trigger.conditions : undefined;

  applyConditionRules(payload, conditions, 'event.payload.');

  return payload;
};

/** Synthesizes an editable webhook test request `{ method, body, query }` from trigger settings. */
export const synthesizeWebhookPayload = (
  trigger: Extract<AutomationTrigger, { kind: 'webhook' }>,
): Record<string, unknown> => {
  const body: Record<string, unknown> = {};
  const query: Record<string, unknown> = {};

  const lookup = trigger.subject;
  const placeholder = lookup?.by === 'primaryEmail' ? 'sample@example.com' : 'sample';

  if (lookup?.field.startsWith('body.')) {
    setNested(body, lookup.field.slice('body.'.length).split('.').filter(Boolean), placeholder);
  } else if (lookup?.field.startsWith('query.')) {
    setNested(query, lookup.field.slice('query.'.length).split('.').filter(Boolean), placeholder);
  }

  applyConditionRules(body, trigger.conditions, 'event.payload.body.');
  applyConditionRules(query, trigger.conditions, 'event.payload.query.');

  return { method: 'POST', body, query };
};

/** Concise label for a recent event option in the test picker. */
export const describeTestEvent = (
  event: Pick<TestEvent, 'id' | 'summary' | 'subjectName' | 'occurredAt'>,
  formatWhen?: (iso: string) => string,
) => {
  const primary = event.summary?.trim() || event.subjectName?.trim() || event.id.slice(0, 8);
  const stamp = formatWhen ? formatWhen(event.occurredAt) : '';

  return stamp ? `${primary} · ${stamp}` : primary;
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
