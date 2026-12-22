import type { CursorQuery } from '@erxes/core-contract';
import { type SQL, sql } from 'drizzle-orm';

/**
 * Keyset paging in any order: (sort value, id), records without a value last. The cursor is a
 * record id; the page reads its sort value from the table, so values keep full precision.
 */

export interface SortedSource {
  /** The rows' id, and what the anchor's sort value is read from. */
  id: SQL;
  from: SQL;
  /** The sort expression over a row. */
  sort: SQL;
  descending: boolean;
}

/** The cursor's record: its id, and whether it has no sort value. */
export interface SortedCursor {
  id: string;
  blank: boolean;
}

/** Whether the cursor's record has no sort value: read it before `sortedWalk`. */
export const blankSort = (sort: SQL) => sql<boolean>`(${sort}) is null`;

/**
 * A page's order, the condition for its rows past `cursor` (`page`), and the one for rows on
 * the other side (`back`, whether there is a page before). Backward walks the list's order
 * the other way: the caller turns its page round.
 *
 * The order leads with a flag that puts records without a value last, so each condition is one
 * row comparison over (flag, value, id), which an index in that order serves as a range.
 */
export const sortedWalk = (source: SortedSource, query: CursorQuery, cursor?: SortedCursor) => {
  const { id, from, sort, descending } = source;
  const forward = query.direction === 'forward';
  const flag = descending ? sql`(${sort}) is not null` : blankSort(sort);
  // A record without a value has this flag.
  const blankFlag = sql.raw(descending ? 'false' : 'true');
  const ascending = (along: boolean) => along !== descending;
  const direction = sql.raw(ascending(forward) ? 'asc' : 'desc');
  const order = [sql`${flag} ${direction}`, sql`${sort} ${direction}`, sql`${id} ${direction}`];

  if (!cursor) return { order, page: undefined, back: undefined };

  /** The rows past the cursor walking the list's way (`along`) or back, the cursor's too if `withCursor`. */
  const side = (along: boolean, withCursor: boolean) => {
    const op = sql.raw(`${ascending(along) ? '>' : '<'}${withCursor ? '=' : ''}`);

    if (!cursor.blank) {
      return sql`(${flag}, ${sort}, ${id}) ${op} (select ${flag}, ${sort}, ${id} from ${from} where ${id} = ${cursor.id})`;
    }

    // Records without a value are last: past one, the list holds only those.
    return along
      ? sql`(${flag} = ${blankFlag} and ${id} ${op} ${cursor.id})`
      : sql`(${flag}, ${id}) ${op} (${blankFlag}, ${cursor.id})`;
  };

  // The cursor's own record is on the page when inclusive, else on the other side, as newest first has it.
  const inclusive = query.cursorMode === 'inclusive';

  return { order, page: side(forward, inclusive), back: side(!forward, !inclusive) };
};
