import type { AssistantChange } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconAlertTriangle, IconCheck, IconX } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Spinner } from 'erxes-ui';
import { use } from 'react';
import { useTranslation } from 'react-i18next';
import { ApprovalBody, ApprovalButtons } from './ApprovalCard';
import { ChangesContext, useChangesRefresh, useThreadChanges } from './useChanges';

const nameOf = ({ title, summary }: AssistantChange) => title ?? summary;

const Line = ({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) => (
  <p className="flex min-w-0 items-start gap-2 text-sm [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0">
    {icon}
    <span className="min-w-0 flex-1">{children}</span>
  </p>
);

const Decided = ({ change }: { change: AssistantChange }) => {
  const { t } = useTranslation('assistant');
  const name = nameOf(change);

  switch (change.status) {
    case 'declined':
      return (
        <Line icon={<IconX aria-hidden className="text-muted-foreground" />}>
          <span className="text-muted-foreground">{t('changes.declined', 'Declined:')}</span> {name}
        </Line>
      );
    case 'failed':
      return (
        <Line icon={<IconAlertTriangle aria-hidden className="text-destructive-text" />}>
          <span className="text-destructive-text">{t('changes.failed', 'Not done:')}</span> {name}
          {change.error && <span className="text-muted-foreground"> · {change.error}</span>}
        </Line>
      );
    default:
      return (
        <Line icon={<IconCheck aria-hidden className="text-success-text" />}>
          <span className="text-muted-foreground">{t('changes.approved', 'Approved:')}</span> {name}
        </Line>
      );
  }
};

const Waiting = ({ change, tell }: { change: AssistantChange; tell: (text: string) => void }) => {
  const { t } = useTranslation('assistant');
  const refresh = useChangesRefresh();

  const decide = useMutation(
    orpc.assistant.decideChange.mutationOptions({
      onSuccess: (decided) =>
        tell(
          decided.status === 'declined'
            ? t('changes.tell-declined', 'Declined: {{name}}', { name: nameOf(decided) })
            : t('changes.tell-approved', 'Approved: {{name}}', { name: nameOf(decided) }),
        ),
      onSettled: refresh,
    }),
  );

  return (
    <section
      aria-label={nameOf(change)}
      className="flex w-full max-w-lg min-w-0 flex-col gap-4 rounded-2xl border bg-card p-4 shadow-sm action-enter"
    >
      <ApprovalBody title={nameOf(change)} effect={change.effect} facts={change.facts} />
      <ApprovalButtons
        effect={change.effect}
        disabled={decide.isPending}
        onDecide={(decision) => decide.mutate({ id: change.id, decision })}
      >
        {decide.isPending && <Spinner size="sm" />}
      </ApprovalButtons>
      {decide.isError && (
        <p role="alert" className="text-xs text-destructive-text">
          {messageOf(decide.error)}
        </p>
      )}
    </section>
  );
};

/** A change the agent asks about: the member decides here, and the agent goes on from that. */
export const ApprovalRow = ({ changeId }: { changeId: string }) => {
  const chat = use(ChangesContext);
  const changes = useThreadChanges(chat?.threadId);
  const change = changes.data?.data.find(({ id }) => id === changeId);

  if (changes.isError)
    return (
      <p role="alert" className="text-sm text-destructive-text">
        {messageOf(changes.error)}
      </p>
    );

  if (!chat || !change) return null;

  return change.status === 'waiting' ? (
    <Waiting change={change} tell={chat.tell} />
  ) : (
    <Decided change={change} />
  );
};
