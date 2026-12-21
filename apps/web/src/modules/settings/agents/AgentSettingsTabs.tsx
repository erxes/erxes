import { Spinner, Tabs } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useAgentMindTabs } from '../agentMind/AgentMindTabs';
import { useKeyPlugins } from '../developer/keys/useKeyPlugins';
import { AgentAccess } from './AgentAccess';
import { AgentChannels } from './AgentChannels';
import { employeeOf } from './agentModes';
import { useAgentPluginTabs } from './AgentPluginParts';
import { AgentRuns } from './AgentRuns';
import { AgentSetup } from './AgentSetup';
import { type SavedAgent, useRefreshAgent } from './savedAgent';

/** What its form edits: a new look saves at once, and must not throw away a brief being typed. */
const formKey = ({
  name,
  instructions,
  provider,
  model,
  portalId,
  web,
  memory,
  inTeam,
  monthlyTokenLimit,
}: SavedAgent) =>
  JSON.stringify([
    name,
    instructions,
    provider,
    model,
    portalId,
    web,
    memory,
    inTeam,
    monthlyTokenLimit,
  ]);

/** Everything a manager sets on an agent, a tab each. */
export const AgentSettingsTabs = ({
  saved,
  tab,
  onTab,
}: {
  saved: SavedAgent;
  tab: string;
  onTab: (tab: string) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const refresh = useRefreshAgent(saved.id);
  const pluginTabs = useAgentPluginTabs(saved.id);
  const mindTabs = useAgentMindTabs(saved);
  const { loading } = useKeyPlugins();
  const employee = employeeOf(saved);

  if (loading) return <Spinner className="mx-auto my-12" />;

  return (
    <Tabs value={tab} onValueChange={onTab}>
      <Tabs.List variant="underline" className="mb-4">
        <Tabs.Trigger value="setup">{t('tab-job', 'Job')}</Tabs.Trigger>
        <Tabs.Trigger value="access">{t('tab-access', 'Access')}</Tabs.Trigger>
        {mindTabs.map((mind) => mind.trigger)}
        {pluginTabs.map((plugin) => plugin.trigger)}
        <Tabs.Trigger value="activity">{t('tab-activity', 'Activity')}</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="setup">
        {employee && <AgentChannels userId={employee.userId} className="mb-5" />}
        <AgentSetup key={formKey(saved)} agent={saved} />
      </Tabs.Content>
      <Tabs.Content value="access">
        <AgentAccess
          key={String(saved.key.updatedAt)}
          agent={saved}
          apiKey={saved.key}
          onSaved={() => void refresh()}
        />
      </Tabs.Content>
      {mindTabs.map((mind) => mind.content)}
      {pluginTabs.map((plugin) => plugin.content)}
      <Tabs.Content value="activity">
        <AgentRuns agentId={saved.id} />
      </Tabs.Content>
    </Tabs>
  );
};
