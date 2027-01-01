import { z } from 'zod';
import { inOrder } from '~/lib/sequence';
import { type ApiProcedure, apiCatalog, wordsOf } from './catalog';
import { addressed, type Change, namesIn, routeAt } from './undo';

const FACTS_MAX = 8;

const LISTED_MAX = 5;

const VALUE_MAX = 300;

/** What records call themselves, the best name first. */
const NAMES = [
  'fullName',
  'name',
  'primaryName',
  'title',
  'label',
  'subject',
  'primaryEmail',
  'email',
  'primaryPhone',
  'number',
  'code',
  'key',
];

const Row = z.record(z.string(), z.unknown());

type Row = z.infer<typeof Row>;

const Plain = z.union([z.string().trim().min(1), z.number()]);

const nameOf = (record: unknown) => {
  const row = Row.safeParse(record).data ?? {};

  const person = [row['firstName'], row['lastName']]
    .flatMap((part) => Plain.safeParse(part).data ?? [])
    .join(' ');

  return person || NAMES.map((name) => Plain.safeParse(row[name]).data).find(Boolean);
};

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const cut = (text: string) => (text.length > VALUE_MAX ? `${text.slice(0, VALUE_MAX)}…` : text);

const shown = (value: unknown): string => {
  if (Array.isArray(value)) {
    const more = value.length - LISTED_MAX;
    const listed = value.slice(0, LISTED_MAX).map(shown).join(', ');

    return more > 0 ? `${listed} +${more}` : listed;
  }

  if (typeof value === 'boolean') return value ? 'yes' : 'no';

  const row = Row.safeParse(value).data;

  if (row)
    return Object.entries(row)
      .flatMap(([key, part]) => {
        const text = shown(part);

        return text ? `${sentence(wordsOf(key))}: ${text}` : [];
      })
      .join('; ');

  return String(Plain.safeParse(value).data ?? '');
};

const collectionOf = (path: string) =>
  path.split('/').findLast((segment) => segment && !segment.startsWith('{')) ?? '';

/** Where records of a kind are read: `customer` at `/customers/{id}`. */
const readerOf = (routes: ApiProcedure[], kind: string) =>
  routes.find(
    (route) =>
      route.method === 'GET' &&
      namesIn(route.path).length === 1 &&
      route.path.endsWith('}') &&
      [`${kind}s`, `${kind.replace(/y$/, 'ie')}s`].includes(collectionOf(route.path)),
  );

const Listed = z.union([
  z.array(Row),
  z.object({ data: z.array(Row) }).transform((page) => page.data),
]);

/** The records an id field names: those of its own route, or the kind it is called after. */
const readerFor = ({ entry, routes }: Change, key: string) => {
  const at = entry.path.indexOf(`{${key}}`);

  if (at !== -1)
    return (
      routeAt(routes, 'GET', entry.path.slice(0, at + key.length + 2)) ??
      routeAt(routes, 'GET', entry.path.slice(0, at - 1))
    );

  const kind = wordsOf(key)
    .replace(/ ?\bids?$/, '')
    .replaceAll(' ', '-');

  const own = entry.path.replace(/\/[^/{}]+$/, '');

  return (
    (kind ? readerOf([...routes, ...apiCatalog().values()], kind) : undefined) ??
    routeAt(routes, 'GET', `${own}/{}`)
  );
};

const isIdField = (change: Change, key: string) =>
  /(^i|I)ds?$/.test(key) || namesIn(change.entry.path).includes(key);

const Filters = z.object({
  required: z.array(z.string()),
  properties: z.record(z.string(), z.unknown()),
});

const Choice = z.object({ enum: z.array(z.string()) });

/** The lists a record may be in: one for each value of a filter the list can't go without. */
const listsOf = ({ input }: ApiProcedure): Record<string, string>[] => {
  const { required = [], properties = {} } = Filters.safeParse(input).data ?? {};

  const lists = required.flatMap((name) =>
    (Choice.safeParse(properties[name]).data?.enum ?? []).map((value) => ({ [name]: value })),
  );

  return lists.length ? lists : [{}];
};

/** A record by its own route, or out of its list when it has none. */
const recordAt = async ({ input, read }: Change, reader: ApiProcedure, id: string) => {
  const places = namesIn(reader.path).map((name) => input[name]);

  if (reader.path.endsWith('}'))
    return read(reader.name, addressed(reader, [...places.slice(0, -1), id]));

  let found: Row | undefined;

  await inOrder(listsOf(reader), async (filter) => {
    if (found) return;

    const list = await read(reader.name, { ...addressed(reader, places), ...filter });

    found = Listed.safeParse(list).data?.find((row) => row['id'] === id);
  });

  return found;
};

const named = async (change: Change, key: string, value: unknown) => {
  const reader = readerFor(change, key);
  const ids = z.array(z.string()).safeParse(Array.isArray(value) ? value : [value]).data;

  if (!reader || !ids) return value;

  const names: unknown[] = [];

  await inOrder(ids.slice(0, LISTED_MAX), async (id) => {
    names.push(nameOf(await recordAt(change, reader, id)) ?? id);
  });

  return [...names, ...ids.slice(LISTED_MAX)];
};

const labelOf = ({ entry }: Change, key: string) => {
  const label = wordsOf(key).replace(/ ?\bids?$/, '');

  return sentence(label || wordsOf(collectionOf(entry.path.replace(/\/[^/{}]+$/, ''))));
};

/** What a change does, for the member who decides: the values it sends, with records by name. */
export const factsOf = async (change: Change) => {
  const facts: { label: string; value: string }[] = [];

  await inOrder(Object.entries(change.input).slice(0, FACTS_MAX), async ([key, sent]) => {
    const value = cut(shown(isIdField(change, key) ? await named(change, key, sent) : sent));

    if (value) facts.push({ label: labelOf(change, key), value });
  });

  return facts;
};
