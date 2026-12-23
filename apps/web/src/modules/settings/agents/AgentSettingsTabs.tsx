import { Spinner, Tabs } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useAgentMindTabs } from '../agentMind/AgentMindTabs';
import { useKeyPlugins } from '../developer/keys/useKeyPlugins';
import { employeeOf } from './agentModes';
import { EmployeeProfile } from './EmployeeProfile';
import { AgentAccess } from './AgentAccess';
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

const CustomerAccess = ({
  saved,
  apiKey,
}: {
  saved: SavedAgent;
  apiKey: NonNullable<SavedAgent['key']>;
}) => {
  const refresh = useRefreshAgent(saved.id);
  const { loading } = useKeyPlugins();

  if (loading) return <Spinner className="mx-auto my-12" />;

  return (
    <AgentAccess
      key={String(apiKey.updatedAt)}
      agent={saved}
      apiKey={apiKey}
      onSaved={() => void refresh()}
    />
  );
};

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
  const employee = employeeOf(saved);
  const pluginTabs = useAgentPluginTabs(saved.id);
  const mindTabs = useAgentMindTabs(saved);
  const customerKey = !saved.inTeam || saved.portalId || saved.plugins.length ? saved.key : null;

  return (
    <Tabs value={tab === 'access' && !customerKey ? 'setup' : tab} onValueChange={onTab}>
      <Tabs.List variant="underline" className="mb-4 max-w-full overflow-x-auto">
        {employee && <Tabs.Trigger value="about">{t('mode-about', 'About')}</Tabs.Trigger>}
        <Tabs.Trigger value="setup">{t('tab-job', 'Job')}</Tabs.Trigger>
        {customerKey && (
          <Tabs.Trigger value="access">{t('customer-access', 'Customer access')}</Tabs.Trigger>
        )}
        {mindTabs.map((mind) => mind.trigger)}
        {pluginTabs.map((plugin) => plugin.trigger)}
        <Tabs.Trigger value="activity">{t('tab-activity', 'Activity')}</Tabs.Trigger>
      </Tabs.List>
      {employee && (
        <Tabs.Content value="about">
          <EmployeeProfile employee={employee} />
        </Tabs.Content>
      )}
      <Tabs.Content value="setup">
        <AgentSetup key={formKey(saved)} agent={saved} />
      </Tabs.Content>
      {customerKey && (
        <Tabs.Content value="access">
          <CustomerAccess saved={saved} apiKey={customerKey} />
        </Tabs.Content>
      )}
      {mindTabs.map((mind) => mind.content)}
      {pluginTabs.map((plugin) => plugin.content)}
      <Tabs.Content value="activity">
        <AgentRuns agentId={saved.id} />
      </Tabs.Content>
    </Tabs>
  );
};
