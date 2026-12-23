import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { avatarOf } from '~/modules/assistant/AgentBloub';
import type { TeamStarter } from './teamStarters';

export type Job = Pick<TeamStarter, 'name' | 'look' | 'instructions'>;

export const useHire = (role: string) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { toast } = useToast();
  const navigate = useNavigate();
  const client = useQueryClient();

  const create = useMutation(
    orpc.agents.create.mutationOptions({
      onSuccess: (agent) => {
        void client.invalidateQueries({ queryKey: orpc.agents.list.key() });
        void client.invalidateQueries({ queryKey: orpc.users.key() });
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

  const hire = ({ name, look, instructions }: Job) => {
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
      role,
    });
  };

  return { hire, pending: create.isPending };
};
