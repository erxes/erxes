import type { AppEvent } from '@erxes/plugin-sdk/integrations';
import { z } from 'zod';

/** A person's message: not the bot's own, nor one of a webhook (erxes's posts come back as one). */
const Message = z.object({
  id: z.string(),
  channel_id: z.string(),
  guild_id: z.string().optional(),
  content: z.string(),
  webhook_id: z.undefined().optional(),
  author: z.object({
    id: z.string(),
    username: z.string(),
    global_name: z.string().nullable().optional(),
    avatar: z.string().nullable().optional(),
    bot: z.literal(false).optional(),
  }),
  mentions: z
    .array(
      z.object({
        id: z.string(),
        username: z.string(),
        global_name: z.string().nullable().optional(),
      }),
    )
    .default([]),
  attachments: z
    .array(
      z.object({
        url: z.string(),
        filename: z.string(),
        content_type: z.string().optional(),
        size: z.number(),
      }),
    )
    .default([]),
  message_reference: z
    .object({
      message_id: z.string().optional(),
      channel_id: z.string().optional(),
      guild_id: z.string().optional(),
    })
    .optional(),
});

type ParentOf = (channelId: string) => string | undefined;

const placeOf = (channelId: string, parentOf: ParentOf) => {
  const parent = parentOf(channelId);

  return parent ? { channelId: parent, threadId: channelId } : { channelId };
};

type Said = z.output<typeof Message>;

type Mentioned = Said['mentions'];

/** `<@123…>` as `@Name`: the people the message mentions, by the name Discord shows. */
const named = (content: string, mentions: Mentioned) =>
  content.replaceAll(/<@!?(\d+)>/g, (code, id: string) => {
    const person = mentions.find((mention) => mention.id === id);

    return person ? `@${person.global_name ?? person.username}` : code;
  });

const repliedTo = ({ channel_id: channelId, message_reference: reference }: Said) =>
  (reference?.channel_id ?? channelId) === channelId ? reference?.message_id : undefined;

const eventOf = (data: unknown, parentOf: ParentOf): AppEvent | null => {
  const message = Message.safeParse(data).data;

  if (!message) return null;

  const { author } = message;

  return {
    id: message.id,
    type: 'message',
    payload: {
      ...placeOf(message.channel_id, parentOf),
      guildId: message.guild_id,
      messageId: message.id,
      replyToMessageId: repliedTo(message),
      mentionedUserIds: message.mentions.map((mention) => mention.id),
      text: named(message.content, message.mentions),
      // Discord's links to them expire within a day: whoever keeps them copies the bytes.
      attachments: message.attachments.map((file) => ({
        url: file.url,
        name: file.filename,
        contentType: file.content_type ?? 'application/octet-stream',
        size: file.size,
      })),
      userId: author.id,
      userName: author.global_name ?? author.username,
      avatarUrl: author.avatar
        ? `https://cdn.discordapp.com/avatars/${author.id}/${author.avatar}.png`
        : undefined,
    },
  };
};

/** A person's edit of their message: a new text, not an embed Discord filled in. */
const Edit = z.object({
  id: z.string(),
  channel_id: z.string(),
  content: z.string(),
  edited_timestamp: z.string(),
  webhook_id: z.undefined().optional(),
  author: z.object({ bot: z.literal(false).optional() }).optional(),
  mentions: Message.shape.mentions,
});

const editOf = (data: unknown, parentOf: ParentOf): AppEvent | null => {
  const edit = Edit.safeParse(data).data;

  return edit
    ? {
        id: `${edit.id}:${edit.edited_timestamp}`,
        type: 'message_edited',
        payload: {
          ...placeOf(edit.channel_id, parentOf),
          messageId: edit.id,
          text: named(edit.content, edit.mentions),
        },
      }
    : null;
};

const Deleted = z.object({ id: z.string(), channel_id: z.string() });

const deletedOf = (data: unknown, parentOf: ParentOf): AppEvent | null => {
  const deleted = Deleted.safeParse(data).data;

  return deleted
    ? {
        id: `${deleted.id}:deleted`,
        type: 'message_deleted',
        payload: { ...placeOf(deleted.channel_id, parentOf), messageId: deleted.id },
      }
    : null;
};

/** The gateway's message events, as the Discord app's events. */
const DISPATCHES: Record<string, (data: unknown, parentOf: ParentOf) => AppEvent | null> = {
  MESSAGE_CREATE: eventOf,
  MESSAGE_UPDATE: editOf,
  MESSAGE_DELETE: deletedOf,
};

const Thread = z.object({ id: z.string(), parent_id: z.string().nullish() });

const Threads = z.object({ threads: z.array(Thread) });

const THREADS_IN: Record<string, (data: unknown) => z.output<typeof Thread>[]> = {
  GUILD_CREATE: (data) => Threads.safeParse(data).data?.threads ?? [],
  THREAD_LIST_SYNC: (data) => Threads.safeParse(data).data?.threads ?? [],
  THREAD_CREATE: (data) => [Thread.safeParse(data).data ?? []].flat(),
  THREAD_UPDATE: (data) => [Thread.safeParse(data).data ?? []].flat(),
};

const Gone = z.object({ id: z.string() });

export class DiscordEvents {
  private readonly parents = new Map<string, string>();

  read(type: string, data: unknown) {
    for (const thread of THREADS_IN[type]?.(data) ?? [])
      if (thread.parent_id) this.parents.set(thread.id, thread.parent_id);

    if (type === 'THREAD_DELETE') this.parents.delete(Gone.safeParse(data).data?.id ?? '');

    return DISPATCHES[type]?.(data, (channelId) => this.parents.get(channelId)) ?? null;
  }
}
