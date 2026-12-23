import type { AgentBlock } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconRefresh, IconSend } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Spinner, Textarea } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Markdown } from '~/modules/assistant/Markdown';
import { AgentBlocks } from './AgentBlocks';
import { type AgentMode, InfoTip } from './AgentFields';
import { NoProvider } from './NoProvider';

interface Turn {
  id: string;
  from: 'you' | 'agent' | 'error';
  text: string;
  blocks: AgentBlock[];
  /** The model that answered, and why it handed the conversation to a person. */
  model: string | null;
  handedOff: string | null;
}

const turnOf = (
  from: Turn['from'],
  text: string,
  answered: Partial<Pick<Turn, 'blocks' | 'model' | 'handedOff'>> = {},
): Turn => ({
  id: crypto.randomUUID(),
  from,
  text,
  blocks: answered.blocks ?? [],
  model: answered.model ?? null,
  handedOff: answered.handedOff ?? null,
});

/** Under an answer: the model that gave it, and the hand off to a person. */
const AnswerNote = ({ turn }: { turn: Turn }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  return (
    <p className="text-xs text-muted-foreground">
      {turn.model}
      {turn.handedOff && (
        <span className="text-destructive-text">
          {' · '}
          {t('handed-off', 'Handed to a person: {{reason}}', { reason: turn.handedOff })}
        </span>
      )}
    </p>
  );
};

/** The conversation so far: the member's messages right, the agent's answers left. */
const Transcript = ({
  turns,
  pending,
  mode,
}: {
  turns: Turn[];
  pending: boolean;
  mode: AgentMode;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  return (
    <div className="flex min-h-64 flex-col gap-3 rounded-lg border bg-background p-4">
      {!turns.length && (
        <p className="m-auto text-sm text-muted-foreground">
          {mode === 'team'
            ? t('try-empty-team', 'Give it a task, as a teammate would.')
            : t('try-empty', 'Ask what a customer would ask.')}
        </p>
      )}
      {turns.map((turn) =>
        turn.from === 'you' ? (
          <p
            key={turn.id}
            className="max-w-md self-end rounded-lg bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground"
          >
            {turn.text}
          </p>
        ) : turn.from === 'agent' ? (
          <div key={turn.id} className="flex max-w-2xl flex-col gap-2">
            <div className="rounded-lg bg-muted px-3 py-2">
              <Markdown text={turn.text} streaming={false} />
            </div>
            <AgentBlocks blocks={turn.blocks} />
            <AnswerNote turn={turn} />
          </div>
        ) : (
          <p key={turn.id} className="text-sm text-destructive-text">
            {turn.text}
          </p>
        ),
      )}
      {pending && <Spinner size="sm" />}
    </div>
  );
};

/** A conversation with the agent as it is saved, under its own access. */
export const TryAgent = ({
  agentId,
  mode,
  connected,
}: {
  agentId: string;
  mode: AgentMode;
  connected: boolean;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const client = useQueryClient();

  const ask = useMutation(
    orpc.agents.try.mutationOptions({
      onSettled: () => client.invalidateQueries({ queryKey: orpc.agents.runs.key() }),
    }),
  );

  const send = () => {
    const message = text.trim();

    if (!message || ask.isPending || !connected) return;

    setTurns((was) => [...was, turnOf('you', message)]);
    setText('');

    ask.mutate(
      { id: agentId, text: message, restart: turns.length === 0 },
      {
        onSuccess: ({ answer, ...answered }) =>
          setTurns((was) => [...was, turnOf('agent', answer, answered)]),
        onError: (failure) => setTurns((was) => [...was, turnOf('error', messageOf(failure))]),
      },
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {!connected && <NoProvider />}
      <div className="flex items-center justify-end gap-2">
        <InfoTip
          label={
            mode === 'team'
              ? t('try-tip-team', 'Both your role and the employee’s role must allow the task.')
              : t(
                  'try-tip',
                  "It answers as a visitor would see it, with the portal's guest routes.",
                )
          }
        />
        <Button
          variant="ghost"
          size="sm"
          disabled={!turns.length || ask.isPending}
          onClick={() => setTurns([])}
        >
          <IconRefresh />
          {t('restart', 'Start again')}
        </Button>
      </div>
      <Transcript turns={turns} pending={ask.isPending} mode={mode} />
      <Composer
        text={text}
        mode={mode}
        disabled={!connected}
        pending={ask.isPending}
        onChange={setText}
        onSend={send}
      />
    </div>
  );
};

const Composer = ({
  text,
  mode,
  disabled,
  pending,
  onChange,
  onSend,
}: {
  text: string;
  mode: AgentMode;
  disabled: boolean;
  pending: boolean;
  onChange: (text: string) => void;
  onSend: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  return (
    <div className="flex items-end gap-2">
      <Textarea
        aria-label={t('try-message', 'Message')}
        value={text}
        rows={2}
        disabled={disabled}
        placeholder={
          mode === 'team'
            ? t('try-placeholder-team', "Summarize today's open deals")
            : t('try-placeholder', 'Do you have this in size M?')
        }
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            onSend();
          }
        }}
      />
      <Button
        size="icon"
        aria-label={t('send', 'Send')}
        disabled={disabled || !text.trim() || pending}
        onClick={onSend}
      >
        <IconSend />
      </Button>
    </div>
  );
};
