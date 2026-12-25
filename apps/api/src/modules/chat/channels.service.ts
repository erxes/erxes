import { caller, chatChannels, chatMembers, type Db, newId } from '@erxes/core-db';
import { and, eq, ilike, isNotNull, isNull, ne } from 'drizzle-orm';
import { callerCan } from '~/http/access';
import { fail } from '~/http/errors';
import { containsPattern } from '~/lib/keyset';
import {
  channelFor,
  type ChannelRow,
  listFindable,
  listMyChannels,
  MANAGE_ALL,
  managedChannel,
} from './channelRows';
import { assertPhoto } from './groups.service';
import { activePeople, addPeople } from './members.service';
import type { ChatInputs } from './inputs';
import { systemLine } from './systemLines';

type Inputs = ChatInputs<'chat'>;

/** The organisation's default channel, which every member is in; made on first use. */
const DEFAULT_CHANNEL = {
  name: 'general',
  topic: 'Everyone in the organisation. Share news and say hello.',
};

const joinDefault = async (client: Db) => {
  const { userId } = caller('user');

  await client
    .insert(chatChannels)
    .values({ id: newId(), kind: 'channel', isDefault: true, ...DEFAULT_CHANNEL })
    .onConflictDoNothing();

  const [found] = await client
    .select({ id: chatChannels.id })
    .from(chatChannels)
    .where(eq(chatChannels.isDefault, true))
    .limit(1);

  if (found)
    await client.insert(chatMembers).values({ channelId: found.id, userId }).onConflictDoNothing();
};

export const listChannels = async (client: Db, input: Inputs['channels']) => {
  const { userId } = caller('user');

  const [inDefault] = await client
    .select({ userId: chatMembers.userId })
    .from(chatMembers)
    .innerJoin(chatChannels, eq(chatChannels.id, chatMembers.channelId))
    .where(and(eq(chatChannels.isDefault, true), eq(chatMembers.userId, userId)))
    .limit(1);

  if (!inDefault) await joinDefault(client);

  return { data: await listMyChannels(client, input.hidden ?? false) };
};

export const browseChannels = async (client: Db, input: Inputs['browse']) => ({
  data: await listFindable(
    client,
    and(
      input.search ? ilike(chatChannels.name, containsPattern(input.search)) : undefined,
      input.archived ? isNotNull(chatChannels.archivedAt) : isNull(chatChannels.archivedAt),
    ),
  ),
});

/** Announcement and role-limited channels are for members with chat.manage. */
const assertRestrictable = (fields: { posting?: string; allowedRoles?: string[] }) => {
  const restricts = fields.posting === 'admins' || Boolean(fields.allowedRoles?.length);

  if (restricts && !callerCan(MANAGE_ALL))
    throw fail('NOT_ALLOWED', 'Announcement and role-limited channels need chat.manage', {
      permission: MANAGE_ALL,
    });
};

export const createChannel = async (client: Db, input: Inputs['create']) => {
  const { memberIds, ...fields } = input;

  assertRestrictable(fields);

  const id = newId();
  const { userId } = caller('user');

  await client.insert(chatChannels).values({ ...fields, id, kind: 'channel', createdBy: userId });
  await client.insert(chatMembers).values({ channelId: id, userId, role: 'owner' });
  await addPeople(
    client,
    id,
    memberIds.filter((member) => member !== userId),
    fields.allowedRoles ?? [],
  );
  await systemLine(client, id, 'created');

  return channelFor(client, id);
};

/** Makes the channel the one everyone is in; members join it the next time they open chat. */
const makeDefault = async (client: Db, id: string) => {
  if (!callerCan(MANAGE_ALL))
    throw fail('NOT_ALLOWED', 'Members who manage chat choose the default channel', {
      permission: MANAGE_ALL,
    });

  await client
    .update(chatChannels)
    .set({ isDefault: false })
    .where(and(eq(chatChannels.isDefault, true), ne(chatChannels.id, id)));
  await client.update(chatChannels).set({ isDefault: true }).where(eq(chatChannels.id, id));
};

/** A group has a name, topic, description and picture; who finds it and posts is a channel's. */
const assertFits = (kind: ChannelRow['kind'], input: Inputs['update']) => {
  if (kind === 'direct') throw fail('NOT_ALLOWED', 'Direct conversations have no settings');

  const channelOnly =
    input.visibility ?? input.posting ?? input.allowedRoles ?? input.isDefault ?? null;

  if (kind === 'group' && channelOnly !== null)
    throw fail('NOT_ALLOWED', 'Only channels are opened to the team or limited to roles');
};

/** The conversation's own lines about what changed. */
const tellChanges = async (client: Db, channel: ChannelRow, changes: Partial<Inputs['update']>) => {
  if (changes.name && changes.name !== channel.name)
    await systemLine(client, channel.id, 'renamed', { body: changes.name });

  if (changes.topic !== undefined && changes.topic !== channel.topic)
    await systemLine(client, channel.id, 'topic', { body: changes.topic || '' });

  if (changes.photoFileId !== undefined && changes.photoFileId !== channel.photoFileId)
    await systemLine(client, channel.id, 'photo');
};

export const updateChannel = async (client: Db, input: Inputs['update']) => {
  const { id, isDefault, ...changes } = input;
  const channel = await managedChannel(client, id);

  assertFits(channel.kind, input);

  if (changes.photoFileId) await assertPhoto(client, changes.photoFileId);

  const becomesDefault = isDefault && !channel.isDefault;

  if (
    (channel.isDefault || becomesDefault) &&
    (changes.visibility ?? channel.visibility) === 'private'
  )
    throw fail('DEFAULT_CHANNEL', 'The default channel stays public');

  if (becomesDefault) await makeDefault(client, id);

  assertRestrictable({
    posting: changes.posting === channel.posting ? undefined : changes.posting,
    allowedRoles:
      changes.allowedRoles && changes.allowedRoles.join() !== channel.allowedRoles.join()
        ? changes.allowedRoles
        : undefined,
  });

  await client
    .update(chatChannels)
    .set({ ...changes, updatedAt: new Date() })
    .where(eq(chatChannels.id, id));
  await tellChanges(client, channel, changes);

  return channelFor(client, id);
};

export const archiveChannel = async (client: Db, { id, archived }: Inputs['archive']) => {
  const channel = await managedChannel(client, id, { archivedOk: true });

  if (channel.isDefault) throw fail('DEFAULT_CHANNEL', 'The default channel stays open');

  if (channel.kind !== 'channel') throw fail('NOT_ALLOWED', 'Only channels are archived');

  if (Boolean(channel.archivedAt) !== archived) {
    await client
      .update(chatChannels)
      .set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
      .where(eq(chatChannels.id, id));
    await systemLine(client, id, archived ? 'archived' : 'restored');
  }

  return channelFor(client, id);
};

export const removeChannel = async (client: Db, id: string) => {
  const channel = await managedChannel(client, id, { archivedOk: true });

  if (channel.isDefault) throw fail('DEFAULT_CHANNEL', 'The default channel stays');

  const owner = channel.membership?.role === 'owner' || callerCan(MANAGE_ALL);

  if (!owner) throw fail('NOT_ALLOWED', 'Only the channel’s owners delete it');

  await client.delete(chatChannels).where(eq(chatChannels.id, id));

  return { ok: true as const, name: channel.name };
};

/** The conversation between the caller and these people, made the first time. */
export const openDirect = async (client: Db, input: Inputs['openDirect']) => {
  const { userId } = caller('user');
  const others = [...new Set(input.userIds)].filter((id) => id !== userId);
  const found = await activePeople(client, others);

  if (found.length !== others.length) throw fail('NOT_FOUND', 'Someone is not on the team');

  const everyone = [userId, ...others].toSorted();
  const directKey = everyone.join(',');
  const id = newId();

  await client
    .insert(chatChannels)
    .values({
      id,
      kind: others.length <= 1 ? 'direct' : 'group',
      visibility: 'private',
      directKey,
      createdBy: userId,
    })
    .onConflictDoNothing();

  const [channel] = await client
    .select({ id: chatChannels.id })
    .from(chatChannels)
    .where(eq(chatChannels.directKey, directKey))
    .limit(1);

  if (!channel) throw fail('NOT_FOUND', 'Conversation not found');

  await client
    .insert(chatMembers)
    .values(everyone.map((member) => ({ channelId: channel.id, userId: member })))
    .onConflictDoNothing();
  await client
    .update(chatMembers)
    .set({ hidden: false })
    .where(and(eq(chatMembers.channelId, channel.id), eq(chatMembers.userId, userId)));

  return channelFor(client, channel.id);
};

export const joinChannel = async (client: Db, id: string) => {
  const channel = await channelFor(client, id);

  if (channel.archivedAt) throw fail('CHANNEL_ARCHIVED', 'The channel is archived');

  if (!channel.membership) {
    await client.insert(chatMembers).values({ channelId: id, userId: caller('user').userId });
    await systemLine(client, id, 'joined');
  }

  return channelFor(client, id);
};
