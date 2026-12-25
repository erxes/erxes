import { MEMBER, needs } from './policyRules';

/**
 * Team chat: every member chats. Who runs a channel (its owners and admins, or chat.manage) depends
 * on the channel, so `modules/chat/channelRows.ts` checks it per record (`managedChannel`).
 */
export const CHAT_ACCESS = {
  'chat.channels': MEMBER,
  'chat.browse': MEMBER,
  'chat.channel': MEMBER,
  'chat.create': MEMBER,
  'chat.update': MEMBER,
  'chat.archive': MEMBER,
  'chat.remove': MEMBER,
  'chat.openDirect': MEMBER,
  'chat.createGroup': MEMBER,
  'chat.clear': MEMBER,
  'chat.join': MEMBER,
  'chat.leave': MEMBER,
  'chat.people': MEMBER,
  'chat.members': MEMBER,
  'chat.addMembers': MEMBER,
  'chat.updateMember': MEMBER,
  'chat.removeMember': MEMBER,
  'chat.updateMembership': MEMBER,
  'chat.markRead': MEMBER,
  'chat.typing': MEMBER,
  'chatMessages.list': MEMBER,
  'chatMessages.thread': MEMBER,
  'chatMessages.get': MEMBER,
  'chatMessages.send': MEMBER,
  'chatMessages.edit': MEMBER,
  'chatMessages.remove': MEMBER,
  'chatMessages.react': MEMBER,
  'chatMessages.pin': MEMBER,
  'chatMessages.pinned': MEMBER,
  'chatMessages.shared': MEMBER,
  'chatMessages.sharedCounts': MEMBER,
  'chatMessages.search': MEMBER,
  // Members read the settings (who may create a channel); chat.manage changes them.
  'chat.settings': MEMBER,
  'chat.updateSettings': needs('chat.manage'),
  // Channel owners and admins (or chat.manage) manage its bridges; using the organisation's
  // connections also requires the integration's permission.
  'chatBridges.connections': MEMBER,
  'chatBridges.overview': needs('chat.manage'),
  'chatBridges.list': MEMBER,
  'chatBridges.create': needs('integrations.manage'),
  'chatBridges.update': MEMBER,
  'chatBridges.remove': MEMBER,
  'chatBridges.test': needs('integrations.manage'),
  // A member's own categories: the service keeps each to its owner.
  'chatCategories.list': MEMBER,
  'chatCategories.create': MEMBER,
  'chatCategories.update': MEMBER,
  'chatCategories.reorder': MEMBER,
  'chatCategories.remove': MEMBER,
  // The service keeps a call to its conversation's members.
  'chatCalls.live': MEMBER,
  'chatCalls.start': MEMBER,
  'chatCalls.join': MEMBER,
  'chatCalls.decline': MEMBER,
  'chatCalls.leave': MEMBER,
  'chatCalls.seen': MEMBER,
} as const;
