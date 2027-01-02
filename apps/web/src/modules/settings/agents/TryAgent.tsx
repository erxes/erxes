import type { AgentBlock } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { type Icon, IconHelp, IconShoppingBag } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { cn } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AgentBar, AgentHero } from '~/modules/assistant/AgentParts';
import { ChatAgentContext, madeChatAgent } from '~/modules/assistant/chatAgent';
import { Composer } from '~/modules/assistant/Composer';
import { KeyNotice, StarterCard } from '~/modules/assistant/EmptyState';
import { ChatFailure } from '~/modules/assistant/RunNotices';
import { Transcript, WorkingRow } from '~/modules/assistant/Transcript';
import type { TranscriptMessage } from '~/modules/assistant/transcriptRows';
import { useAttachments } from '~/modules/assistant/useAttachments';
import { AgentBlocks } from './AgentBlocks';
import { EmployeeModelPicker } from './EmployeeModelPicker';
import type { SavedAgent } from './savedAgent';

/** What an answer carries beside its text: cards, and why it handed over to a person. */
interface AnswerExtra {
  blocks: AgentBlock[];
  handedOff: string | null;
}

interface Task {
  key: string;
  label: string;
  ask: string;
  icon: Icon;
}

/** What a customer would ask, with one click, so nobody starts from an empty box. */
const TASKS: Task[] = [
  {
    key: 'task-help',
    label: 'What can you help me with?',
    ask: 'Hi, what can you help me with?',
    icon: IconHelp,
  },
  {
    key: 'task-sell',
    label: 'What do you offer?',
    ask: 'What do you offer?',
    icon: IconShoppingBag,
  },
];

const userMessage = (text: string): TranscriptMessage => ({
  role: 'user',
  key: crypto.randomUUID(),
  parts: [{ type: 'text', text }],
  postedBy: null,
});

const answerMessage = (key: string, text: string): TranscriptMessage => ({
  role: 'assistant',
  key,
  rows: [{ kind: 'text', key: `${key}-text`, text, streaming: false }],
  plan: null,
  outcome: 'done',
  startedAt: null,
  endedAt: null,
});

/**
 * The conversation with the agent as it is saved, under its own access. An answer comes whole, so
 * stopping only stops waiting for it.
 */
const useTryChat = (agent: SavedAgent) => {
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [extras, setExtras] = useState<Record<string, AnswerExtra>>({});
  const [failure, setFailure] = useState<{ message: string; ask: string } | null>(null);
  const client = useQueryClient();
  const connected = Boolean(agent.runsOn);

  const ask = useMutation(
    orpc.agents.try.mutationOptions({
      onSettled: () => client.invalidateQueries({ queryKey: orpc.agents.runs.key() }),
    }),
  );

  const run = (text: string) => {
    setFailure(null);
    ask.mutate(
      { id: agent.id, text, restart: !messages.some((message) => message.role === 'assistant') },
      {
        onSuccess: ({ answer, blocks, handedOff }) => {
          const key = crypto.randomUUID();

          setMessages((was) => [...was, answerMessage(key, answer)]);
          setExtras((was) => ({ ...was, [key]: { blocks, handedOff } }));
        },
        onError: (error) => setFailure({ message: messageOf(error), ask: text }),
      },
    );
  };

  // A one-click task shows as its short label; the agent gets the full ask.
  const send = (text: string, shown = text) => {
    if (ask.isPending || !connected) return;

    setMessages((was) => [...was, userMessage(shown)]);
    run(text);
  };

  return {
    messages,
    extras,
    failure,
    connected,
    busy: ask.isPending,
    send,
    retry: () => failure && run(failure.ask),
    stop: () => ask.reset(),
  };
};

type TryChat = ReturnType<typeof useTryChat>;

/** Under an answer: its cards, and why it handed the conversation to a person. */
const Under = ({ extra }: { extra: AnswerExtra }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  if (extra.blocks.length === 0 && !extra.handedOff) return null;

  return (
    <div className="mt-3 flex flex-col gap-2">
      <AgentBlocks blocks={extra.blocks} />
      {extra.handedOff && (
        <p className="text-xs text-destructive-text">
          {t('handed-off', 'Handed to a person: {{reason}}', { reason: extra.handedOff })}
        </p>
      )}
    </div>
  );
};

const Footer = ({ chat }: { chat: TryChat }) => {
  const { t } = useTranslation('assistant');

  return (
    <>
      {chat.busy && <WorkingRow label={t('working', 'Working on it…')} />}
      {chat.failure && (
        <ChatFailure
          message={chat.failure.message}
          action={{ label: t('retry', 'Try again'), onClick: chat.retry }}
        />
      )}
    </>
  );
};

/** Under the box of a blank chat: what to ask with one click, and whom it answers as. */
const Tasks = ({ chat }: { chat: TryChat }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-4 overflow-y-auto px-4 pt-3 pb-6">
      {chat.connected ? (
        <ul
          className="grid w-full max-w-2xl grid-cols-1 gap-2 sm:grid-cols-2"
          aria-label={t('tasks', 'Tasks to give it')}
        >
          {TASKS.map((task) => (
            <li key={task.key}>
              <StarterCard
                icon={task.icon}
                label={t(task.key, task.label)}
                onClick={() => chat.send(t(`${task.key}-ask`, task.ask), t(task.key, task.label))}
              />
            </li>
          ))}
        </ul>
      ) : (
        <div className="w-full max-w-3xl">
          <KeyNotice />
        </div>
      )}
      <p className="max-w-2xl text-center text-xs text-muted-foreground">
        {t('try-tip', "It answers as a visitor would see it, with the portal's guest routes.")}
      </p>
    </div>
  );
};

/**
 * A test chat with a customer agent, drawn with the assistant's own chat: its hero, its message
 * box, its starter cards and its transcript.
 */
export const TryAgent = ({ agent }: { agent: SavedAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const chat = useTryChat(agent);
  const chatAgent = madeChatAgent(agent, t('mode-customers', 'Customer agent'));
  const attachments = useAttachments();
  const empty = chat.messages.length === 0;

  return (
    <ChatAgentContext value={chatAgent}>
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {empty ? (
          <AgentHero agent={chatAgent} />
        ) : (
          <>
            <AgentBar agent={chatAgent} threadId={null} />
            <Transcript
              messages={chat.messages}
              footer={<Footer chat={chat} />}
              under={Object.fromEntries(
                Object.entries(chat.extras).map(([key, extra]) => [
                  key,
                  <Under key={key} extra={extra} />,
                ]),
              )}
              actions={{
                busy: chat.busy,
                onAsk: chat.send,
                onAction: (_action, label) => chat.send(label),
              }}
            />
          </>
        )}
        <div
          className={cn(
            'relative px-3 pb-3',
            !empty &&
              'before:pointer-events-none before:absolute before:inset-x-0 before:-top-8 before:h-8 before:bg-linear-to-t before:from-background before:to-transparent',
          )}
        >
          <Composer
            open
            minimal
            roomy={empty}
            model={<EmployeeModelPicker agentId={agent.id} disabled={chat.busy} />}
            agentName={agent.name}
            busy={chat.busy}
            block={chat.connected ? null : 'no-key'}
            blockShown={empty}
            page={null}
            attachments={attachments}
            onHidePage={() => undefined}
            onSend={({ text }) => chat.send(text)}
            onStop={chat.stop}
          />
        </div>
        {empty && <Tasks chat={chat} />}
      </div>
    </ChatAgentContext>
  );
};
