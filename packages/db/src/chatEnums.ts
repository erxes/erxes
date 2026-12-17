/** Team chat's lists, kept with `./enums` (which re-exports them). */

/**
 * `channel`: a named room members find and join; `direct`: two members (or one with an AI
 * employee); `group`: a direct conversation of three to nine members, with no name.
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

/** Slack message subtypes a person's own message comes as; the rest are edits, joins and bots. */
export const SLACK_PERSON_SUBTYPES = ['thread_broadcast', 'file_share'] as const;

/** What a member hears about from a channel. */
export const CHAT_NOTIFY_LEVELS = ['all', 'mentions', 'none'] as const;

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
  'archived',
  'restored',
  'bridged',
  'unbridged',
] as const;

/** Where a message was written: in erxes, or in a bridged app. */
export const CHAT_MESSAGE_SOURCES = ['erxes', 'slack', 'discord', 'telegram', 'webhook'] as const;

/**
 * Apps a channel can be bridged to. `webhook` is any app with incoming and outgoing webhooks
 * (Mattermost, Rocket.Chat, Microsoft Teams, Google Chat, Zapier, n8n).
 */
export const CHAT_BRIDGE_PROVIDERS = ['slack', 'discord', 'telegram', 'webhook'] as const;

/** Which way messages cross a bridge. */
export const CHAT_BRIDGE_DIRECTIONS = ['both', 'inbound', 'outbound'] as const;

/** `failing`: the app refused the last delivery; the bridge keeps trying. */
export const CHAT_BRIDGE_STATUSES = ['active', 'paused', 'failing'] as const;
