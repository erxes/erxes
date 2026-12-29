import MiniSearch from 'minisearch';
import type { ApiProcedure } from './catalog';

const tokenize = (text: string) =>
  text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length > 0);

const stemTerm = (term: string) => {
  const lower = term.toLowerCase();

  if (lower.length <= 1) return null;

  if (/^[a-z]+$/.test(lower)) {
    if (lower.length > 4 && lower.endsWith('ies')) return `${lower.slice(0, -3)}y`;

    if (lower.length > 3 && lower.endsWith('s') && !lower.endsWith('ss') && !lower.endsWith('us')) {
      return lower.slice(0, -1);
    }
  }

  return lower;
};

const termsOf = (text: string) =>
  tokenize(text)
    .map(stemTerm)
    .filter((term): term is string => term !== null);

const localNameOf = (name: string) => name.slice(name.lastIndexOf(':') + 1);

/**
 * Does the query name every word of the route's own name, without its plugin
 * (`catalog.read` of `ecommerce:catalog.read`)? Such a route ranks above routes that share
 * more words but add their own, like `catalog.products.available`.
 */
const coversName = ({ name }: ApiProcedure, queryTerms: Set<string>) => {
  const words = termsOf(localNameOf(name));

  return words.length > 0 && words.every((word) => queryTerms.has(word));
};

/**
 * Ranks procedures with MiniSearch (BM25 + prefix + typo tolerance + Unicode/camelCase tokens).
 * Namespace-prefixed routes are indexed by their local name too so plugins/portals/MCP score
 * fairly beside core routes, and callable routes receive a document boost over disallowed ones.
 */
export const rankProcedures = <E extends ApiProcedure>(
  entries: { procedure: E; allowed: boolean }[],
  query: string,
  limit: number,
) => {
  const queryTerms = new Set(termsOf(query));
  const byName = new Map(entries.map((item) => [item.procedure.name, item]));

  const index = new MiniSearch({
    idField: 'name',
    fields: ['name', 'localName', 'path', 'summary', 'description'],
    tokenize,
    processTerm: stemTerm,
  });

  index.addAll(
    [...byName.values()].map(({ procedure: { name, path, summary, description } }) => ({
      name,
      localName: localNameOf(name),
      path,
      summary,
      description,
    })),
  );

  return index
    .search(query, {
      boost: { localName: 3, name: 2, path: 2, summary: 1, description: 1 },
      boostDocument: (id: unknown) => (typeof id === 'string' && byName.get(id)?.allowed ? 2 : 1),
      prefix: true,
      fuzzy: (term) => (term.length >= 5 ? 0.2 : false),
      combineWith: 'OR',
    })
    .flatMap((hit) => {
      const item = typeof hit.id === 'string' ? byName.get(hit.id) : undefined;

      return item
        ? [{ ...item, score: hit.score, named: coversName(item.procedure, queryTerms) }]
        : [];
    })
    .toSorted(
      (a, b) =>
        Number(b.named) - Number(a.named) ||
        b.score - a.score ||
        Number(b.allowed) - Number(a.allowed) ||
        a.procedure.name.localeCompare(b.procedure.name),
    )
    .slice(0, limit);
};
