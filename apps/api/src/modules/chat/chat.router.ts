import { db } from '@erxes/core-db';
import { audited, recordOf, scoped, unscoped } from '~/orpc';
import {
  bridgesOverview,
  createBridge,
  listBridges,
  listConnections,
  removeBridge,
  testBridge,
  updateBridge,
} from './bridges/bridges.service';
import {
  declineCall,
  joinCall,
  leaveCall,
  listCalls,
  seenInCall,
  startCall,
} from './calls/calls.service';
import {
  createCategory,
  listCategories,
  removeCategory,
  reorderCategories,
  updateCategory,
} from './categories.service';
import { chatSettings, updateChatSettings } from './settings.service';
import {
  archiveChannel,
  browseChannels,
  createChannel,
  joinChannel,
  listChannels,
  openDirect,
  removeChannel,
  updateChannel,
} from './channels.service';
import { channelFor } from './channelRows';
import { createGroup, leaveChannel } from './groups.service';
import { countShared, listShared } from './shared.service';
import {
  addMembers,
  clearChannel,
  listMembers,
  listPeople,
  markRead,
  removeMember,
  updateMember,
  updateMembership,
} from './members.service';
import {
  editMessage,
  listMessages,
  listPinned,
  pinMessage,
  reactToMessage,
  readableMessage,
  readThread,
  removeMessage,
  searchMessages,
  sendMessage,
} from './messages.service';
import { sendTyping } from './typing';

const channelAudit = (action: string) => (channel: { id: string; name: string | null }) =>
  recordOf('chat_channel', action, channel.id, { name: channel.name ?? undefined });

export const chatRouter = {
  channels: scoped.chat.channels.handler(({ input }) => listChannels(db(), input)),
  browse: scoped.chat.browse.handler(({ input }) => browseChannels(db(), input)),
  channel: scoped.chat.channel.handler(({ input }) => channelFor(db(), input.id)),
  create: scoped.chat.create.handler(({ input }) =>
    audited((tx) => createChannel(tx, input), channelAudit('created')),
  ),
  update: scoped.chat.update.handler(({ input }) =>
    audited(
      (tx) => updateChannel(tx, input),
      (channel) => ({ ...channelAudit('updated')(channel), metadata: input }),
    ),
  ),
  archive: scoped.chat.archive.handler(({ input }) =>
    audited(
      (tx) => archiveChannel(tx, input),
      channelAudit(input.archived ? 'archived' : 'restored'),
    ),
  ),
  remove: scoped.chat.remove.handler(({ input }) =>
    audited(
      (tx) => removeChannel(tx, input.id),
      (done) => channelAudit('deleted')({ id: input.id, name: done.name }),
    ).then(() => ({ ok: true as const })),
  ),
  openDirect: scoped.chat.openDirect.handler(({ input }) => openDirect(db(), input)),
  join: scoped.chat.join.handler(({ input }) => joinChannel(db(), input.id)),
  createGroup: scoped.chat.createGroup.handler(({ input }) => createGroup(db(), input)),
  clear: scoped.chat.clear.handler(({ input }) => clearChannel(db(), input)),
  leave: scoped.chat.leave.handler(({ input }) => leaveChannel(db(), input)),
  people: scoped.chat.people.handler(() => listPeople(db())),
  members: scoped.chat.members.handler(({ input }) => listMembers(db(), input.id)),
  addMembers: scoped.chat.addMembers.handler(({ input }) => addMembers(db(), input)),
  updateMember: scoped.chat.updateMember.handler(({ input }) =>
    audited(
      (tx) => updateMember(tx, input),
      () => ({
        ...recordOf('chat_channel', 'member_role_changed', input.id),
        metadata: { userId: input.userId, role: input.role },
      }),
    ),
  ),
  removeMember: scoped.chat.removeMember.handler(({ input }) => removeMember(db(), input)),
  updateMembership: scoped.chat.updateMembership.handler(({ input }) =>
    updateMembership(db(), input),
  ),
  markRead: scoped.chat.markRead.handler(({ input }) => markRead(db(), input)),
  typing: scoped.chat.typing.handler(({ input }) => sendTyping(db(), input)),
  settings: scoped.chat.settings.handler(() => chatSettings(db())),
  updateSettings: scoped.chat.updateSettings.handler(({ input }) =>
    updateChatSettings(db(), input),
  ),
};

export const chatMessagesRouter = {
  list: scoped.chatMessages.list.handler(({ input }) => listMessages(db(), input)),
  thread: scoped.chatMessages.thread.handler(({ input }) => readThread(db(), input.id)),
  get: scoped.chatMessages.get.handler(
    async ({ input }) => (await readableMessage(db(), input.id)).message,
  ),
  send: scoped.chatMessages.send.handler(({ input }) => sendMessage(db(), input)),
  edit: scoped.chatMessages.edit.handler(({ input }) => editMessage(db(), input)),
  remove: scoped.chatMessages.remove.handler(({ input }) => removeMessage(db(), input.id)),
  react: scoped.chatMessages.react.handler(({ input }) => reactToMessage(db(), input)),
  pin: scoped.chatMessages.pin.handler(({ input }) => pinMessage(db(), input)),
  pinned: scoped.chatMessages.pinned.handler(({ input }) => listPinned(db(), input.channelId)),
  shared: scoped.chatMessages.shared.handler(({ input }) => listShared(db(), input)),
  sharedCounts: scoped.chatMessages.sharedCounts.handler(({ input }) =>
    countShared(db(), input.channelId),
  ),
  search: scoped.chatMessages.search.handler(({ input }) => searchMessages(db(), input)),
};

/** Bridges call the other apps, so they open short scopes of their own around the calls. */
export const chatBridgesRouter = {
  connections: scoped.chatBridges.connections.handler(() => listConnections(db())),
  overview: scoped.chatBridges.overview.handler(() => bridgesOverview(db())),
  list: scoped.chatBridges.list.handler(({ input }) => listBridges(db(), input.channelId)),
  create: unscoped.chatBridges.create.handler(({ input }) => createBridge(input)),
  update: unscoped.chatBridges.update.handler(({ input }) => updateBridge(input)),
  remove: unscoped.chatBridges.remove.handler(({ input }) => removeBridge(input.id)),
  test: unscoped.chatBridges.test.handler(({ input }) => testBridge(input.id)),
};

/** Starting and joining ask Cloudflare for the meeting, outside any transaction. */
export const chatCallsRouter = {
  live: scoped.chatCalls.live.handler(() => listCalls(db())),
  start: unscoped.chatCalls.start.handler(({ input }) => startCall(input)),
  join: unscoped.chatCalls.join.handler(({ input }) => joinCall(input.id)),
  decline: scoped.chatCalls.decline.handler(({ input }) => declineCall(db(), input.id)),
  leave: scoped.chatCalls.leave.handler(({ input }) => leaveCall(db(), input.id)),
  seen: scoped.chatCalls.seen.handler(({ input }) => seenInCall(db(), input.id)),
};

/** A member's own categories in the chat list. */
export const chatCategoriesRouter = {
  list: scoped.chatCategories.list.handler(() => listCategories(db())),
  create: scoped.chatCategories.create.handler(({ input }) => createCategory(db(), input)),
  update: scoped.chatCategories.update.handler(({ input }) => updateCategory(db(), input)),
  reorder: scoped.chatCategories.reorder.handler(({ input }) => reorderCategories(db(), input)),
  remove: scoped.chatCategories.remove.handler(({ input }) => removeCategory(db(), input.id)),
};
