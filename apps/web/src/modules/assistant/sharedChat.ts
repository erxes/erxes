import {
  type AssistantMessagePart,
  AssistantSender,
  type AssistantThread,
} from '@erxes/core-contract';
import { createContext, use } from 'react';
import { useCan, useSession } from '~/modules/auth/session';
import { useAgents } from '~/modules/settings/agents/useTeamAgent';
import type { TeamAgent } from './chatAgent';

/** A chat with an AI employee, which the whole team reads and writes in. */
interface SharedChat {
  agent: Pick<TeamAgent, 'name' | 'avatarBody' | 'avatarColor' | 'avatarExpression'>;
  /** Who started it: they wrote the messages from before the team shared the chat. */
  starter: AssistantSender | null;
}

/** The team's chat on screen; null in a member's own chat, where every message is theirs. */
export const SharedChatContext = createContext<SharedChat | null>(null);

export const useSharedChat = () => use(SharedChatContext);

/**
 * What a chat with an AI employee shows of its people: `teamAgent` on the employee's page, and
 * elsewhere the employee the chat's thread names.
 */
export const useChatSharing = (
  thread: AssistantThread | undefined,
  teamAgent: TeamAgent | null,
): SharedChat | null => {
  const agents = useAgents().data;
  const actsAs = thread?.actsAs;
  const agent = teamAgent ?? (actsAs && agents?.find((row) => row.userId === actsAs));

  if (!agent) return null;

  return {
    agent,
    starter: thread?.participants.find((person) => person.id === thread.userId) ?? null,
  };
};

/** Who wrote a message in a chat the team shares; the server adds it. */
export const senderOf = (parts: AssistantMessagePart[]) =>
  parts.flatMap((part) =>
    part.type === 'data-sender' ? (AssistantSender.safeParse(part['data']).data ?? []) : [],
  )[0];

/** Whether the member may delete a chat: their own, or any as who manages the AI employees. */
export const useMayDelete = () => {
  const { user } = useSession();
  const manages = useCan()('assistant.manage');

  return (thread: AssistantThread) => manages || thread.userId === user.id;
};
