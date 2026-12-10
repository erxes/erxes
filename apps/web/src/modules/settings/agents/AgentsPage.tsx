import type { Agent } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconMessageChatbot, IconPlus, IconRobot, IconUsersGroup } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Badge,
  Button,
  Empty,
  PageContainer,
  PageHeader,
  ScrollArea,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';

const NoAgents = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const can = useCan();

  return (
    <Empty>
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconRobot />
        </Empty.Media>
        <Empty.Title>{t('empty', 'No AI employees yet')}</Empty.Title>
      </Empty.Header>
      {can('assistant.manage') && (
        <Empty.Content>
          <Button nativeButton={false} render={<Link to={paths.settings.agentNew} />}>
            <IconPlus />
            {t('add', 'New AI employee')}
          </Button>
        </Empty.Content>
      )}
    </Empty>
  );
};

const AgentRow = ({ agent }: { agent: Agent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const Icon = agent.inTeam ? IconUsersGroup : IconMessageChatbot;

  return (
    <Link
      to={paths.settings.agentOf(agent.id)}
      className="flex items-center gap-3 rounded-lg border bg-background p-4 hover:bg-accent"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted">
        <Icon aria-hidden className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{agent.name}</span>
        {agent.model && (
          <span className="block truncate text-sm text-muted-foreground">{agent.model}</span>
        )}
      </span>
      {!agent.inTeam && <Badge variant="secondary">{t('mode-customers', 'Customer agent')}</Badge>}
    </Link>
  );
};

/** Settings › AI employees: the organisation's AI employees, and the customer agents it made before. */
export const AgentsPage = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const can = useCan();
  const agents = useQuery(orpc.agents.list.queryOptions());

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              { label: t('title', 'AI employees'), to: paths.settings.agents, icon: IconRobot },
            ]}
          />
        </PageHeader.Start>
        <PageHeader.End>
          {can('assistant.manage') && (
            <Button nativeButton={false} render={<Link to={paths.settings.agentNew} />}>
              <IconPlus />
              {t('add', 'New AI employee')}
            </Button>
          )}
        </PageHeader.End>
      </PageHeader>
      <ScrollArea className="flex-1">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 p-6">
          <QueryState query={agents} isEmpty={({ data }) => !data.length} empty={<NoAgents />}>
            {({ data }) => data.map((agent) => <AgentRow key={agent.id} agent={agent} />)}
          </QueryState>
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
