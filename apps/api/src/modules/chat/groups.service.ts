import { caller, chatChannels, chatMembers, type Db, newId, users } from '@erxes/core-db';
import { and, asc, eq, ne } from 'drizzle-orm';
import { readyFile } from '~/modules/files/files.service';
import { fail } from '~/http/errors';
import { channelFor, joinedChannel } from './channelRows';
import type { ChatInputs } from './inputs';
import { addPeople, assertAnotherOwner, ownPeople } from './members.service';
import { systemLine } from './systemLines';

type Inputs = ChatInputs<'chat'>;

/** A conversation's picture is one of the organisation's uploaded images. */
export const assertPhoto = async (client: Db, fileId: string) => {
  const file = await readyFile(client, fileId);

  if (!file.contentType.startsWith('image/'))
    throw fail('INVALID_INPUT', 'The picture is not an image', { issues: [] });
};

/** A named group of the caller's own people; the caller owns it. */
export const createGroup = async (client: Db, { userIds, ...fields }: Inputs['createGroup']) => {
  const { userId } = caller('user');
  const id = newId();

  if (fields.photoFileId) await assertPhoto(client, fields.photoFileId);
  await client
    .insert(chatChannels)
    .values({ ...fields, id, kind: 'group', visibility: 'private', createdBy: userId });
  await client.insert(chatMembers).values({ channelId: id, userId, role: 'owner' });
  await addPeople(
    client,
    id,
    userIds.filter((member) => member !== userId),
    [],
  );
  await systemLine(client, id, 'created');

  return channelFor(client, id);
};

/** The other people of a conversation, those longest in it first; AI employees run nothing. */
const longestIn = (client: Db, channelId: string, userId: string) =>
  client
    .select({ userId: chatMembers.userId, role: chatMembers.role })
    .from(chatMembers)
    .innerJoin(users, eq(users.id, chatMembers.userId))
    .where(
      and(
        eq(chatMembers.channelId, channelId),
        ne(chatMembers.userId, userId),
        eq(users.kind, 'member'),
        eq(users.status, 'active'),
      ),
    )
    .orderBy(asc(chatMembers.joinedAt), asc(chatMembers.userId));

/** A group's owner hands it on by leaving; with nobody left, the group goes. Answers whether it stays. */
const handGroupOn = async (client: Db, channelId: string, wasOwner: boolean) => {
  const rest = await longestIn(client, channelId, caller('user').userId);
  const next = rest[0];

  if (!next) {
    await client.delete(chatChannels).where(eq(chatChannels.id, channelId));

    return false;
  }

  if (wasOwner && !rest.some((member) => member.role === 'owner'))
    await client
      .update(chatMembers)
      .set({ role: 'owner' })
      .where(and(eq(chatMembers.channelId, channelId), eq(chatMembers.userId, next.userId)));

  return true;
};

export const leaveChannel = async (client: Db, { id, silent }: Inputs['leave']) => {
  const channel = await joinedChannel(client, id);
  const { userId } = caller('user');
  const wasOwner = channel.membership?.role === 'owner';

  if (channel.isDefault) throw fail('DEFAULT_CHANNEL', 'Everyone stays in the default channel');

  if (channel.kind === 'direct') throw fail('NOT_ALLOWED', 'Hide a direct conversation instead');

  if (channel.kind === 'group' && !(await handGroupOn(client, id, wasOwner)))
    return { ok: true as const };

  if (channel.kind === 'channel' && wasOwner) await assertAnotherOwner(client, id, userId);

  await client
    .delete(chatMembers)
    .where(and(eq(chatMembers.channelId, id), eq(chatMembers.userId, userId)));
  await ownPeople(client, id);

  if (!silent) await systemLine(client, id, 'left');

  return { ok: true as const };
};
