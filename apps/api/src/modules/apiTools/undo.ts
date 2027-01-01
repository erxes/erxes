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
export const asksFirst = (change: Change) => (restoreOf(change) ? null : change.entry.asks);

/** The fields a route takes. */
const takenBy = ({ input }: ApiProcedure) =>
  Object.keys(Row.safeParse(input['properties']).data ?? {});

/** A field as it was. One sent in part, like custom field values, goes back in part. */
const fieldBefore = (sent: unknown, before: unknown, after: unknown) => {
  const parts = Row.safeParse(sent).data;
  const was = Row.safeParse(before).data;
  const is = Row.safeParse(after).data;

  if (!parts || !was || !is) return { before, after };

  const all = [...new Set([...Object.keys(was), ...Object.keys(is)])];
  const inPart = Object.keys(is).some((key) => !(key in parts));
  const keys = inPart ? all.filter((key) => !isDeepStrictEqual(was[key], is[key])) : all;
  const at = (row: Row) => Object.fromEntries(keys.map((key) => [key, row[key] ?? null]));

  return { before: at(was), after: at(is) };
};

/** An edit goes back to what its record held, in every field it takes that changed with it. */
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

  return async () => {
    const after = rowOf(await read(reader.name, place));

    if (!after) return null;

    const fields = taken
      .filter((key) => !names.includes(key) && key in before && key in after)
      .filter((key) => !isDeepStrictEqual(before[key], after[key]))
      .map((key) => [key, fieldBefore(input[key], before[key], after[key])] as const);

    if (!fields.length) return null;

    return {
      calls: [
        {
          procedure: entry.name,
          input: {
            ...addressed(entry, valuesIn(entry, input)),
            ...Object.fromEntries(fields.map(([key, value]) => [key, value.before])),
          },
        },
      ],
      expected: {
        procedure: reader.name,
        input: place,
        fields: Object.fromEntries(fields.map(([key, value]) => [key, value.after])),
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
          fields: Object.fromEntries(
            takenBy(entry).flatMap((key) => (key in left ? [[key, left[key]]] : [])),
          ),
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

const OPPOSITES: Record<string, string> = {
  archive: 'restore',
  restore: 'archive',
  activate: 'pause',
  pause: 'activate',
};

/** An archived record is restored, a workflow turned on is paused, and the other way round. */
const switched = ({ entry, input, routes }: Change): Plan | null => {
  const at = entry.path.lastIndexOf('/');
  const opposite = OPPOSITES[entry.path.slice(at + 1)];
  const back = opposite && routeAt(routes, 'POST', `${entry.path.slice(0, at)}/${opposite}`);

  return back
    ? () => ({ calls: [{ procedure: back.name, input: addressed(back, valuesIn(entry, input)) }] })
    : null;
};

const Ids = z.object({ ids: z.array(z.string()).min(1) });

/** A removed record comes back by its own route, or out of the recycle bin. */
const removed = (change: Change): Plan | null => {
  const { entry, input, binned } = change;
  const back = restoreOf(change);

  if (back)
    return () => ({
      calls: [{ procedure: back.name, input: addressed(back, valuesIn(entry, input)) }],
    });

  if (entry.method !== 'DELETE' && !entry.path.endsWith('/remove')) return null;

  const ids = Ids.safeParse(input).data?.ids ?? valuesIn(entry, input).slice(-1);

  return async () => {
    const bin = await binned(ids.map(String));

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
  switched(change) ??
  removed(change) ??
  (await tagged(change)) ??
  (() => null);

/** Whether the record still holds what the change left in it. */
export const isUntouched = (now: unknown, fields: Row) => {
  const row = rowOf(now);

  return Object.entries(fields).every(([key, left]) => {
    const parts = Row.safeParse(left).data;
    const held = Row.safeParse(row?.[key]).data;

    return parts && held
      ? Object.entries(parts).every(([name, value]) => isDeepStrictEqual(held[name] ?? null, value))
      : isDeepStrictEqual(row?.[key], left);
  });
};
