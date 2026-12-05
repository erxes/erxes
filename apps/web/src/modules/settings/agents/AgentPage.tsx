import type { AgentSettings, coreContract } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import type { InferContractRouterOutputs } from '@orpc/contract';
import { IconRobot, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Alert,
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
import { useNavigate, useParams } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { providerName, useAssistantProviders, useOffered } from '~/modules/assistant/providers';
import { useKeyPlugins } from '../developer/keys/useKeyPlugins';
import { AgentAccess } from './AgentAccess';
import { AgentFields, ModeSwitch, modeOf, withMode } from './AgentFields';
import { AgentPluginSections, useAgentPluginTabs } from './AgentPluginParts';
import { AgentRuns } from './AgentRuns';
import { TEMPLATES } from './agentTemplates';
import { NoProvider } from './NoProvider';
import { TryAgent } from './TryAgent';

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

/** A shop, hotel or tour agent without a portal can only talk: it can't sell. */
const NoPortal = ({ agent }: { agent: SavedAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const sells = TEMPLATES.some(({ id, customers }) => customers && id === agent.template);

  if (!sells || agent.inTeam || agent.portalId) return null;

  return (
    <Alert variant="destructive">
      <Alert.Title>
        {t('no-portal', "No portal: it can't take orders or bookings or see a customer's own")}
      </Alert.Title>
      <Alert.Description>
        {t('no-portal-text', 'Pick the portal of its shop, hotel or tours under Customers.')}
      </Alert.Description>
    </Alert>
  );
};

const useFailed = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { toast } = useToast();

  return (failure: Error) =>
    toast({
      variant: 'destructive',
      title: t('failed', 'Not saved'),
      description: messageOf(failure),
    });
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

const Setup = ({ agent }: { agent: SavedAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { toast } = useToast();
  const refresh = useRefresh(agent.id);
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

  const { name, instructions, provider, model, portalId, web, inTeam, monthlyTokenLimit } = draft;

  return (
    <div className="space-y-4">
      <ModeSwitch mode={modeOf(draft)} onChange={(mode) => setDraft(withMode(draft, mode))} />
      <NoPortal agent={agent} />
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

/** Settings › Agents › one agent: its words and model, what it may read, and a test chat. */
export const AgentPage = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { id = '' } = useParams();
  const agent = useQuery(orpc.agents.get.queryOptions({ input: { id } }));
  const refresh = useRefresh(id);
  const { loading } = useKeyPlugins();
  const pluginTabs = useAgentPluginTabs(id);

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
        <div className="mx-auto max-w-4xl p-6">
          {loading ? (
            <Spinner className="mx-auto my-12" />
          ) : (
            <QueryState query={agent} className="py-12">
              {(saved) => (
                <Tabs defaultValue="setup">
                  <Tabs.List variant="underline" className="mb-4">
                    <Tabs.Trigger value="setup">{t('tab-setup', 'Setup')}</Tabs.Trigger>
                    <Tabs.Trigger value="access">{t('tab-access', 'Access')}</Tabs.Trigger>
                    {pluginTabs.map((tab) => tab.trigger)}
                    <Tabs.Trigger value="try">{t('tab-try', 'Try it')}</Tabs.Trigger>
                  </Tabs.List>
                  <Tabs.Content value="setup">
                    <Setup key={saved.updatedAt} agent={saved} />
                  </Tabs.Content>
                  <Tabs.Content value="access">
                    <AgentAccess
                      key={String(saved.key.updatedAt)}
                      agent={saved}
                      apiKey={saved.key}
                      onSaved={() => void refresh()}
                    />
                  </Tabs.Content>
                  {pluginTabs.map((tab) => tab.content)}
                  <Tabs.Content value="try">
                    <div className="flex flex-col gap-8">
                      <TryAgent
                        agentId={saved.id}
                        mode={modeOf(saved)}
                        connected={Boolean(saved.runsOn)}
                      />
                      <AgentRuns agentId={saved.id} />
                    </div>
                  </Tabs.Content>
                </Tabs>
              )}
            </QueryState>
          )}
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
