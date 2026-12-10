import type { AgentSettings } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconRobot } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Button,
  PageContainer,
  PageHeader,
  ScrollArea,
  Spinner,
  useToast,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { AccessSection } from '../developer/keys/KeyAccess';
import {
  fitLimits,
  type KeyDraft,
  keyRules,
  newDraft,
  presetAccess,
} from '../developer/keys/keyDraft';
import { useGiver, useKeyPlugins } from '../developer/keys/useKeyPlugins';
import { NewAgentFields } from './NewAgentFields';
import { withContacts } from './teamAccess';
import type { TeamStarter } from './teamStarters';

const useCreateAgent = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { toast } = useToast();
  const navigate = useNavigate();
  const client = useQueryClient();

  return useMutation(
    orpc.agents.create.mutationOptions({
      onSuccess: (agent) => {
        void client.invalidateQueries({ queryKey: orpc.agents.list.key() });
        void client.invalidateQueries({ queryKey: orpc.users.key() });
        void navigate(paths.settings.agentOf(agent.id));
      },
      onError: (failure) =>
        toast({
          variant: 'destructive',
          title: t('create-failed', 'Could not make it'),
          description: messageOf(failure),
        }),
    }),
  );
};

const AgentForm = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const giver = useGiver();
  const create = useCreateAgent();

  const [draft, setDraft] = useState<AgentSettings>({
    name: '',
    instructions: '',
    provider: null,
    model: null,
    portalId: null,
    web: false,
    memory: true,
    inTeam: true,
    monthlyTokenLimit: null,
  });

  const [access, setAccess] = useState<KeyDraft>(() =>
    withContacts(fitLimits(newDraft(giver)), giver),
  );

  const applyStarter = (starter: TeamStarter) => {
    setDraft((was) => ({ ...was, name: starter.name, instructions: starter.instructions }));
    setAccess((was) =>
      withContacts(
        fitLimits({
          ...was,
          preset: starter.preset,
          ...presetAccess(was.kind, starter.preset, giver),
        }),
        giver,
      ),
    );
  };

  const { areas, pluginAccess, actions, integrations, mcpServers } = keyRules(access);
  const ready = draft.name.trim() && draft.instructions.trim();

  return (
    <div className="space-y-4">
      <NewAgentFields draft={draft} onChange={setDraft} onStarter={applyStarter} />
      <AccessSection
        agent
        collapsible
        draft={access}
        onChange={(next) => setAccess(fitLimits(next))}
      />
      <div className="flex justify-end">
        <Button
          disabled={create.isPending || !ready}
          onClick={() =>
            create.mutate({
              ...draft,
              access: { areas, pluginAccess, actions, integrations, mcpServers },
            })
          }
        >
          {create.isPending && <Spinner size="sm" />}
          {t('create-team', 'Make AI employee')}
        </Button>
      </div>
    </div>
  );
};

/** Settings › AI employees › New. Customer agents are Frontline's. */
export const NewAgentPage = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { loading } = useKeyPlugins();

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              { label: t('title', 'AI employees'), to: paths.settings.agents, icon: IconRobot },
              { label: t('add', 'New AI employee'), to: paths.settings.agentNew },
            ]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="flex-1">
        <div className="mx-auto max-w-3xl space-y-4 p-6">
          {loading ? <Spinner className="mx-auto my-12" /> : <AgentForm />}
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
