/** Team chat's lists, kept with `./enums` (which re-exports them). */

/**
 * `channel`: a named room members find and join; `direct`: two members (or one with an AI
 * employee); `group`: several members' own conversation, named or not.
 */
export const CHAT_CHANNEL_KINDS = ['channel', 'direct', 'group'] as const;

/** A public channel shows in the browser to the roles it allows; a private one only to its members. */
export const CHAT_VISIBILITIES = ['public', 'private'] as const;

/** Who writes top-level messages: everyone in it, or only its owners and admins (announcements). */
export const CHAT_POSTING = ['everyone', 'admins'] as const;

/** A member's place in a channel: owners and admins rename it, add and remove people and set it up. */
export const CHAT_MEMBER_ROLES = ['owner', 'admin', 'member'] as const;

/** The roles of CHAT_MEMBER_ROLES that run a channel. */
export const CHAT_RUNNING_ROLES = ['owner', 'admin'] as const;

/** What a member hears about from a channel. */
export const CHAT_NOTIFY_LEVELS = ['all', 'mentions', 'none'] as const;

/** What chat tells the apps of (`core.chat.notified`): a mention, or a direct or group message. */
export const CHAT_NOTIFIED_KINDS = ['mentioned', 'direct'] as const;

/** `system`: core's own line in a channel (someone joined, the topic changed). */
export const CHAT_MESSAGE_KINDS = ['message', 'system'] as const;

/**
 * What a system line says, its first word; what follows a space is the detail (a new name or
 * topic). Its `userId` did it, its `mentions` are the people it was done to.
 */
export const CHAT_SYSTEM_LINES = [
  'created',
  'joined',
  'left',
  'added',
  'removed',
  'renamed',
  'topic',
  'photo',
  'archived',
  'restored',
  'bridged',
  'unbridged',
  'call',
] as const;

export const CHAT_CALL_KINDS = ['voice', 'video'] as const;

/**
 * Where someone stands in a call. `missed`: they never answered; `left`: they were in it, and may
 * come back while it goes on.
 */
export const CHAT_CALL_STATES = ['ringing', 'joined', 'declined', 'left', 'missed'] as const;

/** Where a message was written: in erxes, or in a bridged app. */
export const CHAT_MESSAGE_SOURCES = ['erxes', 'slack', 'discord', 'telegram', 'webhook'] as const;

/**
 * The integrations a channel can be bridged through, by their keys in Settings › Integrations.
 * `webhook` is any app with incoming and outgoing webhooks (Mattermost, Rocket.Chat, Microsoft
 * Teams, Google Chat, Zapier, n8n).
 */
export const CHAT_BRIDGE_PROVIDERS = ['slack', 'discord', 'telegram', 'webhook'] as const;

/** What a conversation's shared items are listed by. */
export const CHAT_SHARED_KINDS = ['media', 'files', 'voice', 'links'] as const;

/** Which way messages cross a bridge. */
export const CHAT_BRIDGE_DIRECTIONS = ['both', 'inbound', 'outbound'] as const;

/** `failing`: the app refused the last delivery; the bridge keeps trying. */
export const CHAT_BRIDGE_STATUSES = ['active', 'paused', 'failing'] as const;
