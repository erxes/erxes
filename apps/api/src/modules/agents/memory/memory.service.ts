import type { MemoryInput } from '@erxes/core-contract/agentMemory';
import { MEMORIES_LISTED_MAX, MEMORY_MAX } from '@erxes/core-contract/agentMemory';
import { MemoryKey } from '@erxes/core-contract/memoryNote';
import { agentMemories, customers, type Db, newId } from '@erxes/core-db';
import type { MEMORY_OWNER_KINDS, MEMORY_SOURCES } from '@erxes/core-db/assistantEnums';
import type { z } from 'zod';
import { and, count, desc, eq, getTableColumns, isNull, ne, or, sql } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { oneRow } from '~/lib/rows';
import { looksSecret } from './secrets';

export interface MemoryOwner {
  ownerKind: (typeof MEMORY_OWNER_KINDS)[number];
  ownerId: string;
}

export type MemoryScope = MemoryOwner & { customerId: string | null };

type Source = (typeof MEMORY_SOURCES)[number];

export type MemoryChange = z.infer<typeof MemoryInput>;

const ownedBy = ({ ownerKind, ownerId }: MemoryOwner) =>
  and(eq(agentMemories.ownerKind, ownerKind), eq(agentMemories.ownerId, ownerId));

const sameCustomer = (customerId: string | null) =>
  customerId === null ? isNull(agentMemories.customerId) : eq(agentMemories.customerId, customerId);

const inScope = (scope: MemoryScope) => and(ownedBy(scope), sameCustomer(scope.customerId));

const customerName = sql<
  string | null
>`nullif(trim(concat_ws(' ', ${customers.firstName}, ${customers.lastName})), '')`;

const named = (client: Db) =>
  client
    .select({
      ...getTableColumns(agentMemories),
      customerName: sql<
        string | null
      >`coalesce(${customerName}, ${customers.primaryEmail}, ${customers.primaryPhone})`,
    })
    .from(agentMemories)
    .leftJoin(customers, eq(customers.id, agentMemories.customerId));

export const namedMemory = async (client: Db, id: string) =>
  oneRow(await named(client).where(eq(agentMemories.id, id)).limit(1));

export const listMemories = (client: Db, owner: MemoryOwner) =>
  named(client)
    .where(ownedBy(owner))
    .orderBy(desc(agentMemories.updatedAt))
    .limit(MEMORIES_LISTED_MAX);

export const recentMemories = (client: Db, scope: MemoryScope, limit: number) =>
  client
    .select({
      key: agentMemories.key,
      content: agentMemories.content,
      customerId: agentMemories.customerId,
    })
    .from(agentMemories)
    .where(
      and(
        ownedBy(scope),
        scope.customerId === null
          ? isNull(agentMemories.customerId)
          : or(isNull(agentMemories.customerId), eq(agentMemories.customerId, scope.customerId)),
      ),
    )
    .orderBy(desc(agentMemories.updatedAt))
    .limit(limit);

const FOUND_MAX = 20;

/** The facts an agent may use here that hold any of the words, those with the most words first. */
export const searchMemories = async (client: Db, scope: MemoryScope, query: string) => {
  const words = query.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];

  const hits = (await recentMemories(client, scope, MEMORY_MAX * 2)).map((row) => {
    const text = `${row.key} ${row.content}`.toLowerCase();

    return { row, found: words.filter((word) => text.includes(word)).length };
  });

  return hits
    .filter(({ found }) => found > 0)
    .toSorted((one, other) => other.found - one.found)
    .slice(0, FOUND_MAX)
    .map(({ row }) => row);
};

/** What is remembered under a key; null when nothing is. */
export const memoryUnder = async (client: Db, scope: MemoryScope, key: string) => {
  const [row] = await client
    .select({ content: agentMemories.content })
    .from(agentMemories)
    .where(and(inScope(scope), eq(agentMemories.key, key)))
    .limit(1)
    .for('update');

  return row?.content ?? null;
};

const KEY_WORDS = 5;

const KEY_CHARS = 48;

const keyFor = (content: string) => {
  const words = content
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .slice(0, KEY_WORDS);

  let key = '';

  for (const word of words) {
    const next = key ? `${key}-${word}` : word;

    if (next.length > KEY_CHARS) break;

    key = next;
  }

  return MemoryKey.safeParse(key).success ? key : `note-${newId(6).toLowerCase()}`;
};

const refuseSecret = (field: 'content' | 'key', text: string) => {
  if (looksSecret(text)) {
    const message = 'This looks like a password, key or token: memories never keep secrets';

    throw fail('INVALID_INPUT', message, { issues: [{ path: [field], message }] });
  }
};

const refuseFull = async (client: Db, scope: MemoryScope, key: string) => {
  const [row] = await client
    .select({
      total: count(),
      same: sql<number>`count(*) filter (where ${agentMemories.key} = ${key})`.mapWith(Number),
    })
    .from(agentMemories)
    .where(inScope(scope));

  if (row && row.total >= MEMORY_MAX && row.same === 0) {
    throw fail('LIMIT_EXCEEDED', `At most ${MEMORY_MAX} memories: forget one first`);
  }
};

interface Edit {
  key: string | undefined;
  content: string;
  source: Source;
  customerId: string | null | undefined;
}

const updateMemory = async (client: Db, owner: MemoryOwner, id: string, edit: Edit) => {
  const [found] = await client
    .select({ customerId: agentMemories.customerId, key: agentMemories.key })
    .from(agentMemories)
    .where(and(eq(agentMemories.id, id), ownedBy(owner)))
    .limit(1)
    .for('update');

  if (!found) throw notFound('Memory');

  const key = edit.key ?? found.key;
  const customerId = edit.customerId === undefined ? found.customerId : edit.customerId;
  const scope = { ...owner, customerId };

  refuseSecret('key', key);

  const [clash] = await client
    .select({ id: agentMemories.id })
    .from(agentMemories)
    .where(and(inScope(scope), eq(agentMemories.key, key), ne(agentMemories.id, id)))
    .limit(1);

  if (clash) throw fail('TAKEN', `Another memory has the key ${key}`, { field: 'key' });

  if (customerId !== found.customerId) await refuseFull(client, scope, key);

  return oneRow(
    await client
      .update(agentMemories)
      .set({ key, content: edit.content, source: edit.source, customerId, updatedAt: sql`now()` })
      .where(eq(agentMemories.id, id))
      .returning(),
  );
};

const upsertMemory = async (
  client: Db,
  scope: MemoryScope,
  change: { key: string; content: string; source: Source },
) => {
  await refuseFull(client, scope, change.key);

  const { orgId, ownerKind, ownerId, customerId, key } = agentMemories;
  const general = scope.customerId === null;

  return oneRow(
    await client
      .insert(agentMemories)
      .values({
        id: newId(),
        ownerKind: scope.ownerKind,
        ownerId: scope.ownerId,
        customerId: scope.customerId,
        ...change,
      })
      .onConflictDoUpdate({
        target: general
          ? [orgId, ownerKind, ownerId, key]
          : [orgId, ownerKind, ownerId, customerId, key],
        targetWhere: general ? isNull(customerId) : sql`${customerId} IS NOT NULL`,
        set: { content: change.content, source: change.source, updatedAt: sql`now()` },
      })
      .returning(),
  );
};

const freeKey = async (client: Db, scope: MemoryScope, content: string) => {
  const [same] = await client
    .select({ key: agentMemories.key })
    .from(agentMemories)
    .where(and(inScope(scope), eq(agentMemories.content, content)))
    .orderBy(desc(agentMemories.updatedAt))
    .limit(1)
    .for('update');

  if (same) return same.key;

  const base = keyFor(content);

  const [taken] = await client
    .select({ id: agentMemories.id })
    .from(agentMemories)
    .where(and(inScope(scope), eq(agentMemories.key, base)))
    .limit(1);

  return taken ? `${base.slice(0, 56)}-${newId(6).toLowerCase()}` : base;
};

export type MemoryTarget = MemoryOwner & { customerId?: string | null | undefined };

export const saveMemory = async (
  client: Db,
  target: MemoryTarget,
  input: MemoryChange,
  source: Source,
) => {
  refuseSecret('content', input.content);

  if (input.key !== undefined) refuseSecret('key', input.key);

  const owner = { ownerKind: target.ownerKind, ownerId: target.ownerId };

  if (input.memoryId) {
    return updateMemory(client, owner, input.memoryId, {
      key: input.key,
      content: input.content,
      source,
      customerId: target.customerId,
    });
  }

  const scope = { ...owner, customerId: target.customerId ?? null };
  const key = input.key ?? (await freeKey(client, scope, input.content));

  return upsertMemory(client, scope, { key, content: input.content, source });
};

/** Forgets the fact under a key and returns what it was; null when there was none. */
export const forgetMemory = async (client: Db, scope: MemoryScope, key: string) => {
  const [removed] = await client
    .delete(agentMemories)
    .where(and(inScope(scope), eq(agentMemories.key, key)))
    .returning({ content: agentMemories.content });

  return removed?.content ?? null;
};

export const removeMemory = async (client: Db, owner: MemoryOwner, id: string) => {
  const removed = await client
    .delete(agentMemories)
    .where(and(eq(agentMemories.id, id), ownedBy(owner)))
    .returning({ id: agentMemories.id });

  if (!removed.length) throw notFound('Memory');

  return { ok: true as const };
};

export const clearMemories = async (client: Db, owner: MemoryOwner) => {
  await client.delete(agentMemories).where(ownedBy(owner));

  return { ok: true as const };
};
