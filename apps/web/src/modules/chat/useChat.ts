import type { ChatChannel, ChatMessage } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import {
  skipToken,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useToast } from 'erxes-ui';
import { forwardPaging } from '~/lib/cursorList';
import { liveOptions } from '~/lib/live';
import { useSession } from '~/modules/auth/session';

/** The page and the sidebar refetch when anything in the conversation changes. */
const channelTopics = (id: string) => [`chat:${id}` as const, 'chat' as const];

export const useChannels = () =>
  useQuery(orpc.chat.channels.queryOptions({ input: {}, ...liveOptions(['chat']) }));

/** The member's own categories in the chat list, in their order. */
export const useCategories = () =>
  useQuery(orpc.chatCategories.list.queryOptions({ ...liveOptions(['chat']) }));

export const useChannel = (id: string | undefined) =>
  useQuery(
    orpc.chat.channel.queryOptions({
      input: id ? { id } : skipToken,
      ...liveOptions(id ? channelTopics(id) : []),
    }),
  );

export const useMessages = (channelId: string) =>
  useInfiniteQuery(
    orpc.chatMessages.list.infiniteOptions({
      input: (page) => ({ ...page, channelId }),
      ...forwardPaging(50),
      ...liveOptions([`chat:${channelId}`]),
    }),
  );

export const useMessage = (id: string, channelId: string) =>
  useQuery(
    orpc.chatMessages.get.queryOptions({
      input: { id },
      ...liveOptions([`chat:${channelId}`]),
    }),
  );

export const useThread = (id: string | null, channelId: string) =>
  useQuery(
    orpc.chatMessages.thread.queryOptions({
      input: id ? { id } : skipToken,
      ...liveOptions([`chat:${channelId}`]),
    }),
  );

export const useMembers = (id: string) =>
  useQuery(orpc.chat.members.queryOptions({ input: { id }, ...liveOptions(channelTopics(id)) }));

/** Whom a message in the conversation may mention: its other people who are still active. */
export const useMentionPeople = (channelId: string) => {
  const { user } = useSession();
  const members = useMembers(channelId);

  return (members.data?.data ?? []).flatMap(({ person, status }) =>
    status === 'active' && person.id !== user.id ? [person] : [],
  );
};

/** How often a direct chat or a group asks who has read it: reading sends no live change. */
const READERS_EVERY_MS = 15_000;

/** The people of a direct chat or a group with how far each has read; not asked in channels. */
export const useReaders = ({ id, kind }: ChatChannel) =>
  useQuery(
    orpc.chat.members.queryOptions({
      input: kind === 'channel' ? skipToken : { id },
      ...liveOptions(channelTopics(id)),
      refetchInterval: READERS_EVERY_MS,
    }),
  );

export const usePinned = (channelId: string) =>
  useQuery(
    orpc.chatMessages.pinned.queryOptions({
      input: { channelId },
      ...liveOptions([`chat:${channelId}`]),
    }),
  );

export const useBridges = (channelId: string, enabled: boolean) =>
  useQuery(
    orpc.chatBridges.list.queryOptions({
      input: enabled ? { channelId } : skipToken,
      ...liveOptions([`chat:${channelId}`]),
    }),
  );

/**
 * The organisation's connections a channel can be bridged through, read afresh each time the
 * setup opens; `waiting` (no connection to the picked app yet, being made in Integrations) asks
 * again every few seconds, so the new one shows up without a reload.
 */
export const useBridgeConnections = (waiting: boolean) =>
  useQuery(
    orpc.chatBridges.connections.queryOptions({
      refetchOnMount: 'always',
      refetchInterval: waiting ? 4000 : false,
    }),
  );

/** Chat's settings: the AI employees that answer, and how long messages are kept. */
export const useChatSettings = () => useQuery(orpc.chat.settings.queryOptions());

/** A mutation that refreshes chat and toasts its failure. */
export const useChatAction = () => {
  const client = useQueryClient();
  const { toast } = useToast();

  return {
    refresh: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: orpc.chat.key() }),
        client.invalidateQueries({ queryKey: orpc.chatMessages.key() }),
        client.invalidateQueries({ queryKey: orpc.chatBridges.key() }),
        client.invalidateQueries({ queryKey: orpc.chatCategories.key() }),
      ]),
    failed: (error: unknown) => toast({ variant: 'destructive', title: messageOf(error) }),
  };
};

export const useSendMessage = () => {
  const { refresh, failed } = useChatAction();

  return useMutation(
    orpc.chatMessages.send.mutationOptions({ onSuccess: refresh, onError: failed }),
  );
};

/** Message actions (react, pin, edit, delete), each refreshing the conversation. */
export const useMessageActions = () => {
  const { refresh, failed } = useChatAction();
  const options = { onSuccess: refresh, onError: failed };

  return {
    react: useMutation(orpc.chatMessages.react.mutationOptions(options)),
    pin: useMutation(orpc.chatMessages.pin.mutationOptions(options)),
    edit: useMutation(orpc.chatMessages.edit.mutationOptions(options)),
    remove: useMutation(orpc.chatMessages.remove.mutationOptions(options)),
  };
};

export const useMarkRead = () =>
  useMutation(orpc.chat.markRead.mutationOptions({ onError: () => undefined }));

/** How a conversation reads in lists: its name, or the people in it. */
export const channelTitle = (channel: Pick<ChatChannel, 'name' | 'people'>) => {
  if (channel.name) return channel.name;

  return channel.people.map((person) => person.name ?? person.email ?? '').join(', ');
};

/** The newest messages last, as a conversation reads. */
export const oldestFirst = (pages: { data: ChatMessage[] }[] | undefined) =>
  (pages ?? []).flatMap((page) => page.data).toReversed();
