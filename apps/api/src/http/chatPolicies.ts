import { MEMBER } from './policyRules';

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
  'chat.join': MEMBER,
  'chat.leave': MEMBER,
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
  'chatMessages.search': MEMBER,
  // Bridges hold other apps' tokens: the channel's owners and admins (or chat.manage) set them up.
  'chatBridges.list': MEMBER,
  'chatBridges.create': MEMBER,
  'chatBridges.update': MEMBER,
  'chatBridges.rotate': MEMBER,
  'chatBridges.remove': MEMBER,
  'chatBridges.test': MEMBER,
} as const;
