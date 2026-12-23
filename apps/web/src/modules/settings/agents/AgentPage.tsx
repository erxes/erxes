import type { AgentSettings, coreContract } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import type { InferContractRouterOutputs } from '@orpc/contract';
import { IconRobot, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Button,
  PageContainer,
  PageHeader,
  ScrollArea,
  Spinner,
  Tabs,
  useConfirm,
  useToast,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryState } from 'nuqs';
import { useNavigate, useParams } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { providerName, useAssistantProviders, useOffered } from '~/modules/assistant/providers';
import { useCan } from '~/modules/auth/session';
import { useTeamMember } from '../team-members/useTeamMembers';
import { TeamMemberRoleSelect } from '../team-members/record/TeamMemberRoleSelect';
import { AgentAccess } from './AgentAccess';
import { AgentFields, modeOf } from './AgentFields';
import { AgentPluginSections, useAgentPluginTabs } from './AgentPluginParts';
import { AgentRuns } from './AgentRuns';
import { useAgentMindTabs } from '../agentMind/AgentMindTabs';
import { NoProvider } from './NoProvider';
import { TryAgent } from './TryAgent';
import { useFailed } from './useFailed';

type SavedAgent = InferContractRouterOutputs<typeof coreContract>['agents']['get'];

const useRefresh = (id: string) => {
  const client = useQueryClient();

  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: orpc.agents.list.key() }),
      client.invalidateQueries({ queryKey: orpc.agents.get.key({ input: { id } }) }),
      client.invalidateQueries({ queryKey: orpc.users.key() }),
    ]);
};

/** The model that answers now, the organisation's default when the agent names none. */
const RunsOn = ({ agent }: { agent: SavedAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { runsOn } = agent;
  const offered = useOffered();
  const providers = useAssistantProviders();

  if (!runsOn) return <NoProvider />;

  if (providers.data?.locked) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('runs-on', 'Answers with {{model}}.', { model: runsOn.model })}
      </p>
    );
  }

  return (
    <QueryState query={providers} loading={null} className="items-start p-0">
      {({ data }) => {
        const model = `${providerName(runsOn.provider, data)} · ${runsOn.model}`;

        return (
          <p className="text-sm text-muted-foreground">
            {agent.provider && offered(agent.provider)
              ? t('runs-on', 'Answers with {{model}}.', { model })
              : t('runs-on-default', "Answers with {{model}}, the organization's default.", {
                  model,
                })}
          </p>
        );
      }}
    </QueryState>
  );
};

const DeleteAgent = ({ agent }: { agent: SavedAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const navigate = useNavigate();
  const refresh = useRefresh(agent.id);
  const { confirm } = useConfirm();

  const remove = useMutation(
    orpc.agents.remove.mutationOptions({
      onSuccess: () => {
        void refresh();
        void navigate(paths.settings.agents);
      },
      onError: useFailed(),
    }),
  );

  return (
    <Button
      variant="ghost"
      tone="destructive"
      disabled={remove.isPending}
      onClick={() =>
        void confirm({
          message: t('remove-confirm', 'Delete {{name}}?', { name: agent.name }),
          options: {
            okLabel: t('remove', 'Delete'),
            variants: { ok: 'destructive' },
          },
        }).then(() => remove.mutate({ id: agent.id }))
      }
    >
      <IconTrash />
      {t('remove', 'Delete')}
    </Button>
  );
};

const EmployeeRole = ({ id }: { id: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const member = useTeamMember(id);

  return (
    <QueryState query={member}>
      {(user) => (
        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-1.5 text-sm">
          <span className="font-medium">{t('role')}</span>
          <div className="min-w-0">
            <TeamMemberRoleSelect user={user} panel />
          </div>
        </div>
      )}
    </QueryState>
  );
};

const Setup = ({ agent }: { agent: SavedAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { toast } = useToast();
  const refresh = useRefresh(agent.id);
  const can = useCan();
  const [draft, setDraft] = useState<AgentSettings>(() => ({ ...agent }));

  const update = useMutation(
    orpc.agents.update.mutationOptions({
      onSuccess: () => {
        void refresh();
        toast({ title: t('saved', 'Saved') });
      },
      onError: useFailed(),
    }),
  );

  const { name, instructions, provider, model, portalId, web, memory, inTeam, monthlyTokenLimit } =
    draft;

  return (
    <div className="space-y-4">
      {agent.userId && agent.inTeam && can('team.view') && <EmployeeRole id={agent.userId} />}
      <RunsOn agent={agent} />
      <AgentFields draft={draft} used={agent.usedThisMonth} onChange={setDraft} />
      <div className="flex justify-between gap-2">
        <DeleteAgent agent={agent} />
        <Button
          disabled={update.isPending || !name.trim() || !instructions.trim()}
          onClick={() =>
            update.mutate({
              id: agent.id,
              name,
              instructions,
              provider,
              model,
              portalId,
              web,
              memory,
              inTeam,
              monthlyTokenLimit,
            })
          }
        >
          {update.isPending && <Spinner size="sm" />}
          {t('save', 'Save')}
        </Button>
      </div>
      <div className="pt-4">
        <AgentPluginSections agentId={agent.id} />
      </div>
    </div>
  );
};

const AgentTabs = ({ saved, onSaved }: { saved: SavedAgent; onSaved: () => void }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const pluginTabs = useAgentPluginTabs(saved.id);
  const mindTabs = useAgentMindTabs(saved);
  const [openTab] = useQueryState('tab');
  const customerKey = !saved.inTeam || saved.portalId || saved.plugins.length ? saved.key : null;
  const initial = openTab === 'access' && !customerKey ? 'setup' : openTab;

  return (
    <Tabs defaultValue={initial ?? 'setup'}>
      <Tabs.List variant="underline" className="mb-4 max-w-full overflow-x-auto">
        <Tabs.Trigger value="setup">{t('tab-setup', 'Setup')}</Tabs.Trigger>
        {customerKey && (
          <Tabs.Trigger value="access">{t('customer-access', 'Customer access')}</Tabs.Trigger>
        )}
        {mindTabs.map((tab) => tab.trigger)}
        {pluginTabs.map((tab) => tab.trigger)}
        <Tabs.Trigger value="try">{t('tab-try', 'Try it')}</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="setup">
        <Setup key={saved.updatedAt} agent={saved} />
      </Tabs.Content>
      {customerKey && (
        <Tabs.Content value="access">
          <AgentAccess
            key={String(customerKey.updatedAt)}
            agent={saved}
            apiKey={customerKey}
            onSaved={onSaved}
          />
        </Tabs.Content>
      )}
      {mindTabs.map((tab) => tab.content)}
      {pluginTabs.map((tab) => tab.content)}
      <Tabs.Content value="try">
        <div className="flex flex-col gap-8">
          <TryAgent agentId={saved.id} mode={modeOf(saved)} connected={Boolean(saved.runsOn)} />
          <AgentRuns agentId={saved.id} />
        </div>
      </Tabs.Content>
    </Tabs>
  );
};

/** Settings › Agents › one agent: its words and model, what it may read, and a test chat. */
export const AgentPage = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { id = '' } = useParams();
  const agent = useQuery(orpc.agents.get.queryOptions({ input: { id } }));
  const refresh = useRefresh(id);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              { label: t('title', 'AI employees'), to: paths.settings.agents, icon: IconRobot },
              { label: agent.data?.name ?? '…', to: paths.settings.agentOf(id) },
            ]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="flex-1">
        <div className="mx-auto max-w-3xl p-4 sm:p-6">
          <QueryState query={agent} gone={paths.settings.agents} className="py-12">
            {(saved) => <AgentTabs saved={saved} onSaved={() => void refresh()} />}
          </QueryState>
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
