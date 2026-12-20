import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { avatarOf } from '~/modules/assistant/AgentBloub';
import { fitLimits, keyRules, newDraft, presetAccess } from '../developer/keys/keyDraft';
import { useGiver } from '../developer/keys/useKeyPlugins';
import { withContacts } from './teamAccess';
import type { TeamStarter } from './teamStarters';

export type Job = Pick<TeamStarter, 'name' | 'look' | 'instructions' | 'preset'>;

/** Hires for a job in one go: its name, its face, its brief and its access come from the job. */
export const useHire = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { toast } = useToast();
  const navigate = useNavigate();
  const client = useQueryClient();
  const giver = useGiver();

  const create = useMutation(
    orpc.agents.create.mutationOptions({
      onSuccess: (agent) => {
        void client.invalidateQueries({ queryKey: orpc.agents.list.key() });
        void client.invalidateQueries({ queryKey: orpc.users.key() });
        // Hired: it opens on its chat, where the first task is one click.
        void navigate(paths.aiTeam.of(agent.id));
      },
      onError: (failure) =>
        toast({
          variant: 'destructive',
          title: t('create-failed', 'Could not make it'),
          description: messageOf(failure),
        }),
    }),
  );

  const hire = ({ name, look, instructions, preset }: Job) => {
    const draft = newDraft(giver);

    const { areas, pluginAccess, actions, integrations, mcpServers } = keyRules(
      withContacts(
        fitLimits({ ...draft, preset, ...presetAccess(draft.kind, preset, giver) }),
        giver,
      ),
    );

    create.mutate({
      name,
      instructions,
      ...avatarOf(look),
      provider: null,
      model: null,
      portalId: null,
      web: false,
      memory: true,
      inTeam: true,
      monthlyTokenLimit: null,
      access: { areas, pluginAccess, actions, integrations, mcpServers },
    });
  };

  return { hire, pending: create.isPending };
};
