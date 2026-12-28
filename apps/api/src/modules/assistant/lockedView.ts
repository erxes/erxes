import { applyImmutable, diffRevisions, type JsonValue } from '@earendil-works/chord/delta';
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

const scrubSaid = (entry: string, locked: boolean) =>
  htmlErrorMessage(entry) ?? (locked ? redactIdentity(entry) : entry);

const createScrubber = (locked: boolean) => {
  const scrubbed = new WeakMap<object, JsonValue>();

  const scrub = (value: JsonValue): JsonValue => {
    if (typeof value !== 'object' || value === null) return value;

    const known = scrubbed.get(value);

    if (known !== undefined) return known;

    if (locked && !Array.isArray(value) && value['role'] === 'system') {
      return { role: 'system', content: '' };
    }

    const result: JsonValue = Array.isArray(value)
      ? value.map(scrub)
      : Object.fromEntries(
          Object.entries(value).flatMap(([key, entry]): [string, JsonValue][] => {
            if (locked && hides(key, entry)) return [];

            if (KEPT.has(key)) return [[key, entry]];

            if (SAID.has(key) && typeof entry === 'string') {
              return [[key, scrubSaid(entry, locked)]];
            }

            return [[key, scrub(entry)]];
          }),
        );

    scrubbed.set(value, result);

    return result;
  };

  return scrub;
};

const SHOWN_DOCS = new Set(['pi.live']);

const docsOf = (view: JsonObject) => {
  const docs = view['docs'];

  return docs !== undefined && isObject(docs) ? docs : {};
};

const shownView = (
  view: JsonValue,
  scrub: (value: JsonValue) => JsonValue,
  locked: boolean,
): JsonValue =>
  locked && isObject(view)
    ? scrub({
        ...view,
        docs: Object.fromEntries(
          Object.entries(docsOf(view)).filter(([kind]) => SHOWN_DOCS.has(kind)),
        ),
      })
    : scrub(view);

const View = z.custom<ConversationView>(
  (value) => typeof value === 'object' && value !== null && 'entries' in value && 'docs' in value,
);

const Entries = z.array(AssistantEntry);

export const lockedEntries = (entries: EntryRecord[]) => {
  const scrub = createScrubber(isModelSelectionLocked());

  return Entries.parse(scrub(copyJson(entries, { omitUndefinedProperties: true })));
};

export async function* lockedEvents(
  events: AsyncIterable<AgentWatchEvent>,
): AsyncGenerator<AgentWatchEvent> {
  const locked = isModelSelectionLocked();
  const scrub = createScrubber(locked);
  let raw: JsonValue = null;
  let shown: JsonValue = null;

  for await (const event of events) {
    if ('value' in event) {
      raw = copyJson(event.value, { omitUndefinedProperties: true });
      shown = shownView(raw, scrub, locked);

      yield { value: View.parse(shown) };

      continue;
    }

    raw = applyImmutable(raw, event.ops);

    const next = shownView(raw, scrub, locked);
    const ops = diffRevisions(shown, next);

    shown = next;

    if (ops.length) yield { ops };
  }
}
