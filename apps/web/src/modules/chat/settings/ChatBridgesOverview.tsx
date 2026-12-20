import type { ChatBridge } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconPlugConnected } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, useFormat } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { assistantOpenState } from '~/modules/assistant/assistantState';
import { chatOpenState, useChatNav } from '../chatState';
import { PanelEmpty } from '../PanelEmpty';
import { PROVIDERS } from '../providers';

const STATUS_VARIANTS = { active: 'success', paused: 'secondary', failing: 'destructive' } as const;

/** Opens the bridge's channel in the chat panel, at its connected apps. */
const useOpenChannel = () => {
  const { openChannel, showDetails } = useChatNav();
  const setOpen = useSetAtom(chatOpenState);
  const setAssistantOpen = useSetAtom(assistantOpenState);

  return (channelId: string) => {
    openChannel(channelId);
    showDetails('apps');
    setAssistantOpen(false);
    setOpen(true);
  };
};

const Row = ({ bridge, onOpen }: { bridge: ChatBridge; onOpen: () => void }) => {
  const { t } = useTranslation('chat');
  const format = useFormat();
  const { icon: Icon, name } = PROVIDERS[bridge.provider];
  const last = bridge.lastDeliveredAt ?? bridge.lastReceivedAt;
  const problem = bridge.status === 'failing' ? bridge.lastError : bridge.inboundError;

  return (
    <li className="flex items-center gap-3 py-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
        <Icon className="size-4 text-foreground" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <button
          type="button"
          onClick={onOpen}
          className="truncate text-left text-sm font-medium text-foreground hover:underline"
        >
          #{bridge.channelName ?? ''}
          <span className="font-normal text-muted-foreground"> · {bridge.name}</span>
        </button>
        <span className="truncate text-xs text-muted-foreground">
          {name} · {bridge.connectionName}
          {last &&
            ` · ${t('last-activity', 'Last message {{when}}', { when: format.relative(last) })}`}
        </span>
        {problem && <span className="truncate text-xs text-destructive-text">{problem}</span>}
      </div>
      <Badge
        variant={bridge.inboundStatus === 'broken' ? 'destructive' : STATUS_VARIANTS[bridge.status]}
        size="sm"
      >
        {bridge.inboundStatus === 'broken'
          ? t('status-failing', 'Failing')
          : t(`status-${bridge.status}`, bridge.status)}
      </Badge>
    </li>
  );
};

/** Every channel's bridges, failing ones first; a channel opens in the chat panel. */
export const ChatBridgesOverview = () => {
  const { t } = useTranslation('chat');
  const bridges = useQuery(orpc.chatBridges.overview.queryOptions());
  const open = useOpenChannel();

  return (
    <section className="flex flex-col gap-1 rounded-lg border bg-background p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">{t('apps', 'Connected apps')}</h2>
          <p className="text-sm text-muted-foreground">
            {t(
              'apps-overview-hint',
              'Channels bridged to Slack, Discord, Telegram or a webhook app. Their tokens are kept in Integrations.',
            )}
          </p>
        </div>
        <Button variant="outline" render={<Link to={paths.settings.integrations} />}>
          {t('integrations', 'Integrations')}
        </Button>
      </div>
      <QueryState query={bridges} className="py-8">
        {({ data }) =>
          data.length ? (
            <ul className="divide-y">
              {data.map((bridge) => (
                <Row key={bridge.id} bridge={bridge} onOpen={() => open(bridge.channelId)} />
              ))}
            </ul>
          ) : (
            <PanelEmpty
              icon={<IconPlugConnected />}
              title={t('no-bridges', 'Not connected to other apps')}
              hint={t(
                'no-bridges-anywhere',
                'Connect an app from a channel’s details › Apps; it shows here.',
              )}
            />
          )
        }
      </QueryState>
    </section>
  );
};
