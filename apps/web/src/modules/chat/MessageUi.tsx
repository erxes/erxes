import type { AssistantAction, ChatChannel, ChatMessage } from '@erxes/core-contract';
import { UiReply } from '~/modules/assistant/ui/UiReply';
import { useSendMessage } from './useChat';

const formatActionValue = (value: unknown): string => {
  if (Array.isArray(value)) return value.map(formatActionValue).filter(Boolean).join(', ');

  if (typeof value === 'string') return value.trim();

  if (typeof value === 'number' || typeof value === 'boolean') return String(value);

  return '';
};

const formatChatAction = (action: AssistantAction, label: string) => {
  const heading = label.trim() || action.name.replaceAll('_', ' ');

  const details = Object.entries(action.context ?? {})
    .map(([key, value]) => {
      const text = formatActionValue(value);

      return text ? `${key}: ${text}` : '';
    })
    .filter(Boolean)
    .join(', ');

  return details ? `${heading} (${details})` : heading;
};

/** Renders an A2UI chat reply and routes its interactive buttons and suggestions back into chat. */
export const MessageUi = ({
  message,
  channelKind,
  live,
  inThread = false,
}: {
  message: ChatMessage;
  channelKind?: ChatChannel['kind'];
  live: boolean;
  inThread?: boolean;
}) => {
  const send = useSendMessage();

  const post = (text: string) => {
    const clean = text.trim();

    if (!clean || send.isPending) return;

    const agentId =
      channelKind !== 'direct' && message.person?.kind === 'agent' ? message.userId : null;

    const mentionName = message.person?.name ?? message.person?.email ?? '';
    const body = agentId && mentionName ? `@${mentionName} ${clean}` : clean;

    send.mutate({
      channelId: message.channelId,
      threadId: inThread ? (message.threadId ?? message.id) : (message.threadId ?? undefined),
      body,
      mentions: agentId ? [agentId] : [],
    });
  };

  return (
    <UiReply
      text={message.body}
      state={{ streaming: false, working: send.isPending, live, superseded: false }}
      actions={{
        onAsk: post,
        onAction: (action, label) => post(formatChatAction(action, label)),
      }}
      stage={null}
    />
  );
};
