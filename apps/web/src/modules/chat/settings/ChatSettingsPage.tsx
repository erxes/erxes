import type { ChatSettings } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconMessages } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AppBreadcrumb, PageContainer, PageHeader, ScrollArea, Select, useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';
import { useChatSettings } from '../useChat';
import { ChatAgentsSetting } from './ChatAgentsSetting';
import { ChatBridgesOverview } from './ChatBridgesOverview';

/** Messages are kept forever, or this many days. */
const RETENTION = ['forever', '30', '90', '180', '365', '730'] as const;

const isRetention = (value: unknown): value is (typeof RETENTION)[number] =>
  RETENTION.some((option) => option === value);

const useSave = () => {
  const { t } = useTranslation('chat');
  const client = useQueryClient();
  const { toast } = useToast();

  return useMutation(
    orpc.chat.updateSettings.mutationOptions({
      onSuccess: (next) => {
        client.setQueryData(orpc.chat.settings.queryKey(), next);
        toast({ title: t('settings-saved', 'Chat settings saved') });
      },
      onError: (error) => toast({ variant: 'destructive', title: messageOf(error) }),
    }),
  );
};

/** How long messages are kept. */
const Retention = ({
  days,
  disabled,
  onChange,
}: {
  days: number | null;
  disabled: boolean;
  onChange: (days: number | null) => void;
}) => {
  const { t } = useTranslation('chat');
  const value = days ? String(days) : 'forever';

  const label = (option: (typeof RETENTION)[number]) =>
    option === 'forever'
      ? t('keep-forever', 'Keep forever')
      : t('keep-days', 'Delete after {{count}} days', { count: Number(option) });

  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-background p-5">
      <div className="space-y-1">
        <h2 className="text-base font-semibold">{t('message-history', 'Message history')}</h2>
        <p className="text-sm text-muted-foreground">
          {t(
            'message-history-hint',
            'Older messages are deleted for good, threads once their last reply is that old.',
          )}
        </p>
      </div>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (isRetention(next)) onChange(next === 'forever' ? null : Number(next));
        }}
      >
        <Select.Trigger className="w-64" aria-label={t('message-history', 'Message history')}>
          <Select.Value>{isRetention(value) ? label(value) : value}</Select.Value>
        </Select.Trigger>
        <Select.Content>
          {RETENTION.map((option) => (
            <Select.Item key={option} value={option}>
              {label(option)}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
    </section>
  );
};

const Sections = ({ settings }: { settings: ChatSettings }) => {
  const save = useSave();
  const editable = useCan()('chat.manage') && !save.isPending;

  return (
    <>
      <ChatBridgesOverview />
      <ChatAgentsSetting
        agentIds={settings.agentIds}
        disabled={!editable}
        onChange={(agentIds) => save.mutate({ agentIds })}
      />
      <Retention
        days={settings.retentionDays}
        disabled={!editable}
        onChange={(retentionDays) => save.mutate({ retentionDays })}
      />
    </>
  );
};

/** Settings › Chat: the apps chat is connected to, the AI employees that answer, message history. */
export const ChatSettingsPage = () => {
  const { t } = useTranslation('chat');
  const settings = useChatSettings();

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('chat', 'Chat'), to: paths.settings.chat, icon: IconMessages }]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="flex-1">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
          <QueryState query={settings} className="py-12">
            {(data) => <Sections settings={data} />}
          </QueryState>
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
