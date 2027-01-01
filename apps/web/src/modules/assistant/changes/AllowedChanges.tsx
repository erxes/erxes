import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

/** What the member let an agent do without asking, to take back; nothing while there is none. */
export const AllowedChanges = ({ agentId }: { agentId: string | undefined }) => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();
  const client = useQueryClient();
  const allowed = useQuery(orpc.assistant.allowances.queryOptions({ input: { agentId } }));

  const remove = useMutation(
    orpc.assistant.removeAllowance.mutationOptions({
      onError: (error) => toast({ variant: 'destructive', title: messageOf(error) }),
      onSettled: () => client.invalidateQueries({ queryKey: orpc.assistant.allowances.key() }),
    }),
  );

  if (allowed.isError)
    return (
      <p role="alert" className="text-sm text-destructive-text">
        {messageOf(allowed.error)}
      </p>
    );

  if (!allowed.data?.data.length) return null;

  return (
    <section className="mt-6 flex flex-col gap-2">
      <h3 className="text-sm font-medium">{t('changes.allowed', 'Runs without asking you')}</h3>
      <ul className="flex flex-col divide-y rounded-xl border">
        {allowed.data.data.map(({ id, label }) => (
          <li key={id} className="flex items-center gap-2 py-1.5 pr-1.5 pl-3 text-sm">
            <span className="min-w-0 flex-1 truncate">{label}</span>
            <Button
              variant="ghost"
              size="sm"
              tone="muted"
              aria-label={t('changes.ask-again-for', 'Ask again: {{label}}', { label })}
              disabled={remove.isPending}
              onClick={() => remove.mutate({ id })}
            >
              {t('changes.ask-again', 'Ask again')}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
};
