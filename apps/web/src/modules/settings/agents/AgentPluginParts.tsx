import { Spinner, Tabs } from 'erxes-ui';
import { Suspense } from 'react';
import { PluginBoundary } from '~/modules/plugins/PluginBoundary';
import { AGENT_RECORD_TYPE } from '~/modules/plugins/pluginConfig';
import { PluginRecordExtensions } from '~/modules/plugins/PluginRecordExtensions';
import { usePluginTabsOn } from '~/modules/plugins/PluginRelationTabs';

export const AgentPluginSections = ({ agentId }: { agentId: string }) => (
  <PluginRecordExtensions contentType={AGENT_RECORD_TYPE} contentId={agentId} frame="card" />
);

export const useAgentPluginTabs = (agentId: string) =>
  usePluginTabsOn(AGENT_RECORD_TYPE).map(
    ({ value, label, plugin, tab: { component: Content } }) => ({
      trigger: (
        <Tabs.Trigger key={value} value={value}>
          {label}
        </Tabs.Trigger>
      ),
      content: (
        <Tabs.Content key={value} value={value}>
          <PluginBoundary name={plugin} compact resetKey={agentId}>
            <Suspense fallback={<Spinner area="lg" />}>
              <Content
                contentType={AGENT_RECORD_TYPE}
                contentId={agentId}
                customerIds={[]}
                companyIds={[]}
              />
            </Suspense>
          </PluginBoundary>
        </Tabs.Content>
      ),
    }),
  );
