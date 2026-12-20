import { z } from 'zod';

const CHAT_GROUPS = new Set(['chat', 'chatMessages', 'chatBridges']);

const NamesChannel = z.object({ channelId: z.string() });

const NamesChat = z.object({ id: z.string() });

const channelNamed = (group: string, input: Record<string, unknown>) =>
  NamesChannel.safeParse(input).data?.channelId ??
  (group === 'chat' ? NamesChat.safeParse(input).data?.id : undefined);

export const outsideChannel = (
  channelId: string | undefined,
  name: string,
  input: Record<string, unknown>,
) => {
  const [group = ''] = name.split('.');

  return (
    channelId !== undefined && CHAT_GROUPS.has(group) && channelNamed(group, input) !== channelId
  );
};
