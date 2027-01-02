import { isDeepStrictEqual } from 'node:util';
import type { ChangeUndo } from '@erxes/core-db';
import { z } from 'zod';
import { inOrder } from '~/lib/sequence';
import type { ApiProcedure } from './catalog';

const Row = z.record(z.string(), z.unknown());

type Row = z.infer<typeof Row>;

/** A change about to be made, with what says how to take it back. */
export interface Change {
  entry: ApiProcedure;
  input: Row;
  /** The routes of its own API: core's, or its plugin's. */
  routes: ApiProcedure[];
  /** What a route that changes nothing answers the same caller; undefined when it refuses. */
  read: (procedure: string, input: Row) => Promise<unknown>;
  /** The recycle bin's ids of records removed just now. */
  binned: (recordIds: string[]) => Promise<string[]>;
}

/** Once the change is made, the calls that take it back; null when nothing does. */
export type Plan = (result: unknown) => Promise<ChangeUndo | null> | ChangeUndo | null;

export const namesIn = (path: string) =>
  [...path.matchAll(/\{([^}]+)\}/g)].flatMap(([, name]) => name ?? []);

const unnamed = (path: string) => path.replace(/\{[^}]*\}/g, '{}');

export const routeAt = (routes: ApiProcedure[], method: string, path: string) =>
  routes.find(
    (route) => !route.denied && route.method === method && unnamed(route.path) === unnamed(path),
  );

const valuesIn = ({ path }: ApiProcedure, input: Row) => namesIn(path).map((name) => input[name]);

/** The input of a route whose path takes `values` in order, whatever it calls them. */
export const addressed = ({ path }: ApiProcedure, values: unknown[]): Row =>
  Object.fromEntries(namesIn(path).map((name, index) => [name, values[index]]));

const rowOf = (value: unknown) =>
  Row.safeParse(value === undefined ? undefined : JSON.parse(JSON.stringify(value))).data;

/** A removed record's own way back, such as a custom object's `restore`. */
const restoreOf = ({ entry, routes }: Change) =>
  entry.method === 'DELETE' ? routeAt(routes, 'POST', `${entry.path}/restore`) : undefined;

/** Why a member decides before the change is made; null when it can be taken back or does no harm. */
export const asksFirst = (change: Change) => {
  const { entry, input } = change;
  const harmless = entry.asksWith !== undefined && !input[entry.asksWith];

  return harmless || restoreOf(change) ? null : entry.asks;
};

/** The fields a route takes, each with its JSON schema. */
const takenBy = ({ input }: ApiProcedure) => Row.safeParse(input['properties']).data ?? {};

const ClearedByNull = z.object({
  additionalProperties: z.object({ anyOf: z.array(z.looseObject({})) }),
});

/** A map whose values may be null is changed in part: what is not sent stays, and null clears. */
const takesParts = (field: unknown) =>
  ClearedByNull.safeParse(field).data?.additionalProperties.anyOf.some(
    ({ type }) => type === 'null',
  ) ?? false;

/** What a record holds in these fields; one it does not show is left out. */
const heldIn = (row: Row, keys: string[]) =>
  Object.fromEntries(keys.flatMap((key) => (key in row ? [[key, row[key]]] : [])));

/** A field as it was. One sent in part, like custom field values, goes back in part. */
const fieldBefore = (field: unknown, sent: unknown, before: unknown, after: unknown) => {
  const parts = Row.safeParse(sent).data;
  const was = Row.safeParse(before).data;
  const is = Row.safeParse(after).data;

  if (!parts || !was || !is) return { before, after, inPart: false };

  const all = [...new Set([...Object.keys(was), ...Object.keys(is)])];
  const inPart = takesParts(field) || Object.keys(is).some((key) => !(key in parts));

  if (!inPart) return { before, after, inPart };

  const keys = all.filter((key) => !isDeepStrictEqual(was[key], is[key]));
  const at = (row: Row) => Object.fromEntries(keys.map((key) => [key, row[key] ?? null]));

  return { before: at(was), after: at(is), inPart };
};

/**
 * An edit goes back to what its record held, in every field it takes that changed with it. A PUT
 * replaces the rest too: what it sent goes along, and an edit of any field it takes stops the undo.
 */
const edited = async ({ entry, input, routes, read }: Change): Promise<Plan | null> => {
  const reader =
    entry.method === 'PATCH' || entry.method === 'PUT'
      ? routeAt(routes, 'GET', entry.path)
      : undefined;

  if (!reader) return null;

  const place = addressed(reader, valuesIn(entry, input));
  const names = namesIn(entry.path);
  const sent = Object.keys(input).filter((key) => !names.includes(key));
  const before = rowOf(await read(reader.name, place));

  if (!before || sent.some((key) => !(key in before))) return null;

  const taken = takenBy(entry);
  const replaces = entry.method === 'PUT';

  return async () => {
    const after = rowOf(await read(reader.name, place));

    if (!after) return null;

    const shown = Object.keys(taken).filter(
      (key) => !names.includes(key) && key in before && key in after,
    );

    const fields = shown
      .filter((key) => !isDeepStrictEqual(before[key], after[key]))
      .map((key) => [key, fieldBefore(taken[key], input[key], before[key], after[key])] as const);

    if (!fields.length) return null;

    return {
      calls: [
        {
          procedure: entry.name,
          input: {
            ...(replaces ? input : addressed(entry, valuesIn(entry, input))),
            ...Object.fromEntries(fields.map(([key, value]) => [key, value.before])),
          },
        },
      ],
      expected: {
        procedure: reader.name,
        input: place,
        fields: {
          ...(replaces && heldIn(after, shown)),
          ...Object.fromEntries(fields.map(([key, value]) => [key, value.after])),
        },
        inPart: fields.flatMap(([key, value]) => (value.inPart ? [key] : [])),
      },
    };
  };
};

/** What it made goes again, unless someone worked on it since. */
const made = ({ entry, input, routes, read }: Change): Plan | null => {
  if (!entry.creates) return null;

  const one = routeAt(routes, 'DELETE', `${entry.path}/{}`);
  const many = one ? undefined : routeAt(routes, 'POST', `${entry.path}/remove`);
  const remover = one ?? many;

  if (!remover) return null;

  const reader = routeAt(routes, 'GET', `${entry.path}/{}`);

  return async (result) => {
    const row = rowOf(result);
    const id = row?.[namesIn(remover.path).at(-1) ?? 'id'] ?? row?.['id'];

    if (typeof id !== 'string') return null;

    const place = reader && addressed(reader, [...valuesIn(entry, input), id]);
    const left = reader && place && rowOf(await read(reader.name, place));

    return {
      ...(left && {
        expected: {
          procedure: reader.name,
          input: place,
          fields: heldIn(left, Object.keys(takenBy(entry))),
        },
      }),
      calls: [
        {
          procedure: remover.name,
          input: one ? addressed(one, [...valuesIn(entry, input), id]) : { ids: [id] },
        },
      ],
    };
  };
};

/** What switches a record over, with the way back and the state that way leads to. */
const SWITCHES: Record<string, { back: string; to: string }> = {
  archive: { back: 'restore', to: 'active' },
  restore: { back: 'archive', to: 'archived' },
  activate: { back: 'pause', to: 'paused' },
  pause: { back: 'activate', to: 'active' },
};

const State = z.object({ status: z.string().optional(), archivedAt: z.unknown().optional() });

const stateOf = (record: Row) => {
  const state = State.safeParse(record).data;

  return state?.status ?? (state?.archivedAt ? 'archived' : 'active');
};

/**
 * An archived record is restored, a workflow turned on is paused, and the other way round; not one
 * that was in neither state before, like a draft. One edited since stays: turning a workflow on
 * would publish that edit.
 */
const switched = async ({ entry, input, routes, read }: Change): Promise<Plan | null> => {
  const at = entry.path.lastIndexOf('/');
  const place = entry.path.slice(0, at);
  const change = SWITCHES[entry.path.slice(at + 1)];
  const back = change && routeAt(routes, 'POST', `${place}/${change.back}`);

  if (!back) return null;

  const values = valuesIn(entry, input);
  const undo = { calls: [{ procedure: back.name, input: addressed(back, values) }] };
  const reader = routeAt(routes, 'GET', place);

  if (!reader) return () => undo;

  const editor = routeAt(routes, 'PATCH', place) ?? routeAt(routes, 'PUT', place);
  const edits = editor ? Object.keys(takenBy(editor)) : [];
  const where = addressed(reader, values);
  const record = async () => rowOf(await read(reader.name, where));

  const before = await record();

  if (!before || stateOf(before) !== change.to) return null;

  return async () => {
    const after = await record();

    if (!after || stateOf(after) === change.to) return null;

    const fields = heldIn(after, [...Object.keys(State.shape), ...edits]);

    return { ...undo, expected: { procedure: reader.name, input: where, fields } };
  };
};

const Ids = z.object({ ids: z.array(z.string()).min(1) });

/** A removed record comes back by its own route, or out of the recycle bin. */
const removed = async (change: Change): Promise<Plan | null> => {
  const { entry, input, binned } = change;
  const back = restoreOf(change);

  if (back)
    return () => ({
      calls: [{ procedure: back.name, input: addressed(back, valuesIn(entry, input)) }],
    });

  if (entry.method !== 'DELETE' && !entry.path.endsWith('/remove')) return null;

  const ids = (Ids.safeParse(input).data?.ids ?? valuesIn(entry, input).slice(-1)).map(String);
  const already = new Set(await binned(ids));

  return async () => {
    const bin = (await binned(ids)).filter((id) => !already.has(id));

    return bin.length ? { calls: [{ procedure: 'trash.restore', input: { ids: bin } }] } : null;
  };
};

const TAGGED_MAX = 100;

const Tagging = z.object({
  ids: z.array(z.string()).min(1).max(TAGGED_MAX),
  add: z.array(z.string()).default([]),
  remove: z.array(z.string()).default([]),
});

const Tagged = z.object({ tagIds: z.array(z.string()) });

/** Each tag comes off the records that lacked it, and back on those that had it. */
const tagged = async ({ entry, input, routes, read }: Change): Promise<Plan | null> => {
  const reader = entry.path.endsWith('/tag')
    ? routeAt(routes, 'GET', `${entry.path.slice(0, -'/tag'.length)}/{}`)
    : undefined;

  const change = Tagging.safeParse(input).data;

  if (!reader || !change) return null;

  const held = new Map<string, string[]>();

  await inOrder(change.ids, async (id) => {
    const row = Tagged.safeParse(await read(reader.name, addressed(reader, [id]))).data;

    if (row) held.set(id, row.tagIds);
  });

  const having = (tagId: string, had: boolean) =>
    [...held].flatMap(([id, tagIds]) => (tagIds.includes(tagId) === had ? [id] : []));

  const calls = [
    ...change.add.map((tagId) => ({ ids: having(tagId, false), remove: [tagId] })),
    ...change.remove.map((tagId) => ({ ids: having(tagId, true), add: [tagId] })),
  ].filter(({ ids }) => ids.length);

  return () =>
    calls.length ? { calls: calls.map((undo) => ({ procedure: entry.name, input: undo })) } : null;
};

/**
 * How to take the change back, read from the API's own shape: a PATCH beside a GET, a POST beside
 * a DELETE, `archive` beside `restore`. So it works for every plugin whose routes are shaped alike.
 */
export const planUndo = async (change: Change): Promise<Plan> =>
  (await edited(change)) ??
  made(change) ??
  (await switched(change)) ??
  (await removed(change)) ??
  (await tagged(change)) ??
  (() => null);

/** Whether the record still holds what the change left in it. */
export const isUntouched = (
  now: unknown,
  { fields, inPart = [] }: NonNullable<ChangeUndo['expected']>,
) => {
  const row = rowOf(now);

  return Object.entries(fields).every(([key, left]) => {
    const held = Row.safeParse(row?.[key]).data;

    return inPart.includes(key) && held
      ? Object.entries(Row.parse(left)).every(([name, value]) =>
          isDeepStrictEqual(held[name] ?? null, value),
        )
      : isDeepStrictEqual(row?.[key], left);
  });
};
