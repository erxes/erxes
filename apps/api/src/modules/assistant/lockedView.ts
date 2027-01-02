import {
  applyImmutable,
  diffRevisions,
  type JsonValue,
  type Op,
} from '@earendil-works/chord/delta';
import { copyJson } from '@earendil-works/chord/json';
import type { ConversationView, EntryRecord } from '@earendil-works/pi-durable';
import { htmlErrorMessage } from '@erxes/core-contract';
import { AssistantEntry } from '@erxes/core-contract/assistantEntries';
import { z } from 'zod';
import type { AgentWatchEvent } from '~/modules/agents/watch';
import { isModelSelectionLocked, redactIdentity } from './locked';

const NAMED = new Set([
  'api',
  'provider',
  'model',
  'modelId',
  'responseId',
  'thinkingSignature',
  'textSignature',
  'thoughtSignature',
]);

const SAID = new Set(['errorMessage', 'detail', 'error', 'reason']);

const KEPT = new Set(['arguments', 'details']);

type JsonObject = { [key: string]: JsonValue };

const isObject = (value: JsonValue): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const hides = (key: string, value: JsonValue) =>
  NAMED.has(key) && (typeof value === 'string' || isObject(value));

const mapChanged = <T>(items: readonly T[], fn: (item: T) => T): readonly T[] => {
  let next: T[] | null = null;

  for (const [index, item] of items.entries()) {
    const mapped = fn(item);

    if (mapped !== item) {
      next ??= items.slice(0, index);
      next.push(mapped);
    } else if (next) {
      next.push(item);
    }
  }

  return next ?? items;
};

const mapProp = (
  value: JsonObject,
  key: string,
  fn: (inner: JsonValue) => JsonValue,
): JsonObject => {
  const current = value[key];

  if (current === undefined) return value;
  const next = fn(current);

  return next === current ? value : { ...value, [key]: next };
};

const mapJsonProp = (
  value: JsonValue,
  key: string,
  fn: (inner: JsonValue) => JsonValue,
): JsonValue => (isObject(value) ? mapProp(value, key, fn) : value);

const mapJsonArray = (value: JsonValue, fn: (item: JsonValue) => JsonValue): JsonValue => {
  if (!Array.isArray(value)) return value;
  const next = mapChanged(value, fn);

  return next === value ? value : [...next];
};

const scrubHtmlText = (value: JsonValue): JsonValue =>
  typeof value === 'string' ? (htmlErrorMessage(value) ?? value) : value;

const scrubHtmlField = (value: JsonValue, key: string): JsonValue =>
  mapJsonProp(value, key, scrubHtmlText);

const scrubHtmlMessage = (value: JsonValue): JsonValue =>
  isObject(value) && value['role'] === 'assistant' ? scrubHtmlField(value, 'errorMessage') : value;

const scrubHtmlEntryValue = (value: JsonValue): JsonValue =>
  mapJsonProp(value, 'model', (model) => mapJsonArray(model, scrubHtmlMessage));

const scrubHtmlEntry = (entry: EntryRecord): EntryRecord => {
  if (!entry.model) return entry;

  const next = mapChanged(entry.model, (message) => {
    if (message.role !== 'assistant' || !message.errorMessage) return message;
    const cleaned = htmlErrorMessage(message.errorMessage);

    return cleaned ? { ...message, errorMessage: cleaned } : message;
  });

  return next === entry.model ? entry : { ...entry, model: [...next] };
};

const scrubHtmlFailure = (value: JsonValue) => scrubHtmlField(value, 'detail');
const scrubHtmlLive = (value: JsonValue) => mapJsonProp(value, 'runFailure', scrubHtmlFailure);
const scrubHtmlDocs = (value: JsonValue) => mapJsonProp(value, 'pi.live', scrubHtmlLive);

const scrubHtmlViewValue = (value: JsonValue): JsonValue =>
  mapJsonProp(
    mapJsonProp(value, 'entries', (entries) => mapJsonArray(entries, scrubHtmlEntryValue)),
    'docs',
    scrubHtmlDocs,
  );

const scrubHtmlSetValue = (path: readonly (string | number)[], value: JsonValue): JsonValue => {
  const [first, second, third, fourth, fifth] = path;

  if (first === 'docs') {
    if (path.length === 1) return scrubHtmlDocs(value);

    if (second !== 'pi.live') return value;

    if (path.length === 2) return scrubHtmlLive(value);

    if (third !== 'runFailure') return value;

    if (path.length === 3) return scrubHtmlFailure(value);

    return path.length === 4 && fourth === 'detail' ? scrubHtmlText(value) : value;
  }

  if (first !== 'entries') return value;

  if (path.length === 1) return mapJsonArray(value, scrubHtmlEntryValue);

  if (path.length === 2) return scrubHtmlEntryValue(value);

  if (third !== 'model') return value;

  if (path.length === 3) return mapJsonArray(value, scrubHtmlMessage);

  if (path.length === 4) return scrubHtmlMessage(value);

  return path.length === 5 && fifth === 'errorMessage' ? scrubHtmlText(value) : value;
};

const scrubHtmlOp = (op: Op): Op => {
  if (op[0] === 'r') {
    const next = scrubHtmlViewValue(op[1]);

    return next === op[1] ? op : ['r', next];
  }

  if (op[0] === 's') {
    const next = scrubHtmlSetValue(op[1], op[2]);

    return next === op[2] ? op : ['s', op[1], next];
  }

  if (op[0] === 'p') {
    const [first, , third] = op[1];

    const scrubItem =
      op[1].length === 1 && first === 'entries'
        ? scrubHtmlEntryValue
        : op[1].length === 3 && first === 'entries' && third === 'model'
          ? scrubHtmlMessage
          : null;

    if (!scrubItem) return op;
    const next = mapChanged(op[4], scrubItem);

    return next === op[4] ? op : ['p', op[1], op[2], op[3], [...next]];
  }

  return op;
};

const scrubHtmlView = (view: ConversationView): ConversationView => {
  const entries = mapChanged(view.entries, scrubHtmlEntry);
  const live = view.docs['pi.live'];
  const nextLive = live ? mapProp(live, 'runFailure', scrubHtmlFailure) : live;

  if (entries === view.entries && nextLive === live) return view;

  return {
    ...view,
    ...(entries !== view.entries && { entries: [...entries] }),
    ...(nextLive && nextLive !== live && { docs: { ...view.docs, 'pi.live': nextLive } }),
  };
};

const scrubbed = new WeakMap<object, JsonValue>();

const scrub = (value: JsonValue): JsonValue => {
  if (typeof value !== 'object' || value === null) return value;

  const known = scrubbed.get(value);

  if (known !== undefined) return known;

  if (!Array.isArray(value) && value['role'] === 'system') return { role: 'system', content: '' };

  const result: JsonValue = Array.isArray(value)
    ? value.map(scrub)
    : Object.fromEntries(
        Object.entries(value).flatMap(([key, entry]): [string, JsonValue][] => {
          if (hides(key, entry)) return [];

          if (KEPT.has(key)) return [[key, entry]];

          if (SAID.has(key) && typeof entry === 'string') return [[key, redactIdentity(entry)]];

          return [[key, scrub(entry)]];
        }),
      );

  scrubbed.set(value, result);

  return result;
};

const SHOWN_DOCS = new Set(['pi.live', 'pi.inbox']);

const docsOf = (view: JsonObject) => {
  const docs = view['docs'];

  return docs !== undefined && isObject(docs) ? docs : {};
};

const shownView = (view: JsonValue): JsonValue =>
  isObject(view)
    ? scrub(
        scrubHtmlViewValue({
          ...view,
          docs: Object.fromEntries(
            Object.entries(docsOf(view)).filter(([kind]) => SHOWN_DOCS.has(kind)),
          ),
        }),
      )
    : scrub(view);

const View = z.custom<ConversationView>(
  (value) => typeof value === 'object' && value !== null && 'entries' in value && 'docs' in value,
);

const Entries = z.array(AssistantEntry);

export const lockedEntries = (entries: EntryRecord[]) => {
  const cleaned = [...mapChanged(entries, scrubHtmlEntry)];

  return isModelSelectionLocked()
    ? Entries.parse(scrub(copyJson(cleaned, { omitUndefinedProperties: true })))
    : cleaned;
};

export async function* lockedEvents(
  events: AsyncIterable<AgentWatchEvent>,
): AsyncGenerator<AgentWatchEvent> {
  if (!isModelSelectionLocked()) {
    for await (const event of events) {
      if ('value' in event) {
        const next = scrubHtmlView(event.value);

        yield next === event.value ? event : { value: next };
      } else {
        const next = mapChanged(event.ops, scrubHtmlOp);

        yield next === event.ops ? event : { ops: next };
      }
    }

    return;
  }

  let raw: JsonValue = null;
  let shown: JsonValue = null;

  for await (const event of events) {
    if ('value' in event) {
      raw = copyJson(event.value, { omitUndefinedProperties: true });
      shown = shownView(raw);

      yield { value: View.parse(shown) };

      continue;
    }

    raw = applyImmutable(raw, event.ops);

    const next = shownView(raw);
    const ops = diffRevisions(shown, next);

    shown = next;

    if (ops.length) yield { ops };
  }
}
