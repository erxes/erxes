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
});

type Mentioned = z.output<typeof Message>['mentions'];

/** `<@123…>` as `@Name`: the people the message mentions, by the name Discord shows. */
const named = (content: string, mentions: Mentioned) =>
  content.replaceAll(/<@!?(\d+)>/g, (code, id: string) => {
    const person = mentions.find((mention) => mention.id === id);

    return person ? `@${person.global_name ?? person.username}` : code;
  });

const eventOf = (data: unknown): AppEvent | null => {
  const message = Message.safeParse(data).data;

  if (!message) return null;

  const { author } = message;

  return {
    id: message.id,
    type: 'message',
    payload: {
      channelId: message.channel_id,
      guildId: message.guild_id,
      messageId: message.id,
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

const editOf = (data: unknown): AppEvent | null => {
  const edit = Edit.safeParse(data).data;

  return edit
    ? {
        id: `${edit.id}:${edit.edited_timestamp}`,
        type: 'message_edited',
        payload: {
          channelId: edit.channel_id,
          messageId: edit.id,
          text: named(edit.content, edit.mentions),
        },
      }
    : null;
};

const Deleted = z.object({ id: z.string(), channel_id: z.string() });

const deletedOf = (data: unknown): AppEvent | null => {
  const deleted = Deleted.safeParse(data).data;

  return deleted
    ? {
        id: `${deleted.id}:deleted`,
        type: 'message_deleted',
        payload: { channelId: deleted.channel_id, messageId: deleted.id },
      }
    : null;
};

/** The gateway's message events, as the Discord app's events. */
export const DISPATCHES: Record<string, (data: unknown) => AppEvent | null> = {
  MESSAGE_CREATE: eventOf,
  MESSAGE_UPDATE: editOf,
  MESSAGE_DELETE: deletedOf,
};
