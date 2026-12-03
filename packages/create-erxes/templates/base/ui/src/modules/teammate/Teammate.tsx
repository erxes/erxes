import { IconSend } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Badge, Button, Input, Skeleton, Spinner, type TRecordSlotProps } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';

export const TeammateSection = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('__id__');
  const team = useQuery(orpc.teammates.list.queryOptions());

  if (team.isPending) return <Skeleton className="h-5 w-24" />;

  const agent = team.data?.find((one) => one.id === contentId);

  if (!agent) return <Badge variant="secondary">{t('teammate-not-run', 'Not run here')}</Badge>;

  return (
    <div className="flex gap-2">
      <Badge variant="info">{t('teammate-runs', 'Runs here')}</Badge>
      {agent.readsOnly && (
        <Badge variant="secondary">{t('teammate-reads-only', 'Reads only')}</Badge>
      )}
    </div>
  );
};

const textOf = (value: FormDataEntryValue | null) => (typeof value === 'string' ? value : '');

export const TeammateTab = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('__id__');
  const ask = useMutation(orpc.teammates.ask.mutationOptions());

  return (
    <div className="flex flex-col gap-3 py-2">
      <form
        className="flex gap-2"
        action={(form) => ask.mutate({ agentId: contentId, text: textOf(form.get('text')) })}
      >
        <Input
          name="text"
          aria-label={t('teammate-ask', 'Ask it')}
          placeholder={t('teammate-ask-placeholder', 'What is on my plate today?')}
          maxLength={2000}
          required
        />
        <Button type="submit" disabled={ask.isPending}>
          {ask.isPending ? <Spinner size="sm" /> : <IconSend />}
          {t('teammate-ask', 'Ask it')}
        </Button>
      </form>
      {ask.data && <p className="whitespace-pre-wrap text-sm">{ask.data.answer}</p>}
      {ask.error && <p className="text-sm text-destructive-text">{ask.error.message}</p>}
    </div>
  );
};
