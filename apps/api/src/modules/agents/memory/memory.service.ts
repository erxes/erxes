import type { MemoryInput } from '@erxes/core-contract/agentMemory';
import { MEMORIES_LISTED_MAX, MEMORY_MAX, MemoryKey } from '@erxes/core-contract/agentMemory';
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

const keyFor = (content: string) => {
  const words = content
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .slice(0, 5)
    .join('-')
    .slice(0, 48)
    .replace(/-+$/, '');

  return MemoryKey.safeParse(words).success ? words : `note-${newId(6).toLowerCase()}`;
};

const refuseSecret = (content: string) => {
  if (looksSecret(content)) {
    const message = 'This looks like a password, key or token: memories never keep secrets';

    throw fail('INVALID_INPUT', message, { issues: [{ path: ['content'], message }] });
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

const updateMemory = async (
  client: Db,
  owner: MemoryOwner,
  id: string,
  change: { key: string; content: string; source: Source },
) => {
  const [found] = await client
    .select({ customerId: agentMemories.customerId })
    .from(agentMemories)
    .where(and(eq(agentMemories.id, id), ownedBy(owner)))
    .limit(1);

  if (!found) throw notFound('Memory');

  const [clash] = await client
    .select({ id: agentMemories.id })
    .from(agentMemories)
    .where(
      and(
        inScope({ ...owner, customerId: found.customerId }),
        eq(agentMemories.key, change.key),
        ne(agentMemories.id, id),
      ),
    )
    .limit(1);

  if (clash) throw fail('TAKEN', `Another memory has the key ${change.key}`, { field: 'key' });

  return oneRow(
    await client
      .update(agentMemories)
      .set({ ...change, updatedAt: sql`now()` })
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

export const saveMemory = async (
  client: Db,
  scope: MemoryScope,
  input: MemoryChange,
  source: Source,
) => {
  refuseSecret(input.content);

  const change = { key: input.key ?? keyFor(input.content), content: input.content, source };

  return input.memoryId
    ? updateMemory(client, scope, input.memoryId, change)
    : upsertMemory(client, scope, change);
};

export const forgetMemory = async (client: Db, scope: MemoryScope, key: string) => {
  const removed = await client
    .delete(agentMemories)
    .where(and(inScope(scope), eq(agentMemories.key, key)))
    .returning({ id: agentMemories.id });

  return removed.length > 0;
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
