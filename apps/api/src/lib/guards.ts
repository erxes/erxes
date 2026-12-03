import { apiKeys, caller, type Db, users } from '@erxes/core-db';
import { inArray } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { unique } from '~/lib/contacts';

/** 400 INVALID_TYPE unless the type is namespaced by the calling plugin. */
export const assertPluginNamespace = (plugin: string, type: string) => {
  if (!type.startsWith(`${plugin}.`)) {
    throw fail('INVALID_TYPE', `The type must start with "${plugin}."`);
  }
};

const membersOf = async (client: Db, userIds: (string | null | undefined)[]) => {
  const wanted = unique(userIds);

  if (!wanted.length) return { all: true, plugins: [] };

  const rows = await client
    .select({ id: users.id, plugin: users.plugin })
    .from(users)
    .where(inArray(users.id, wanted));

  return {
    all: rows.length === wanted.length,
    plugins: rows.flatMap((row) => (row.plugin ? [row.plugin] : [])),
  };
};

const allMembers = async (client: Db, userIds: (string | null | undefined)[]) =>
  (await membersOf(client, userIds)).all;

/** 400 INVALID_ACTOR unless every user is a team member of the organisation. */
export const assertMembers = async (client: Db, userIds: (string | null | undefined)[]) => {
  if (!(await allMembers(client, userIds))) {
    throw fail('INVALID_ACTOR', 'The actor is not a team member of this organisation');
  }
};

export const assertActors = async (client: Db, userIds: (string | null | undefined)[]) => {
  const { all, plugins } = await membersOf(client, userIds);
  const who = caller();

  if (!all) throw fail('INVALID_ACTOR', 'The actor is not a team member of this organisation');

  if (plugins.some((plugin) => who.type !== 'plugin' || who.plugin !== plugin))
    throw fail('INVALID_ACTOR', 'A bot acts only through its own plugin');
};

/** 400 INVALID_ACTOR unless every agent key is an API key of the organisation. */
export const assertAgentKeys = async (client: Db, keyIds: (string | null | undefined)[]) => {
  const wanted = unique(keyIds);

  if (!wanted.length) return;

  const rows = await client
    .select({ id: apiKeys.id })
    .from(apiKeys)
    .where(inArray(apiKeys.id, wanted));

  if (rows.length !== wanted.length)
    throw fail('INVALID_ACTOR', 'The agent key is not an API key of this organisation');
};

/** 400 INVALID_OWNER unless a record's new owner is a team member of the organisation. */
export const assertOwner = async (client: Db, ownerId: string | null | undefined) => {
  if (!(await allMembers(client, [ownerId]))) {
    throw fail('INVALID_OWNER', 'The owner is not a team member of this organisation');
  }
};
