import type { AssistantAppearance } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { avatarOf } from '~/modules/assistant/AgentBloub';

export interface HireDraft {
  name: string;
  look: AssistantAppearance;
}

/** Hires an AI employee and opens its chat, where it asks what to do first. */
export const useHire = (role: string) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { toast } = useToast();
  const navigate = useNavigate();
  const client = useQueryClient();

  const create = useMutation(
    orpc.agents.create.mutationOptions({
      onSuccess: ({ id }) => {
        void client.invalidateQueries({ queryKey: orpc.agents.list.key() });
        void client.invalidateQueries({ queryKey: orpc.users.key() });
        void navigate(paths.aiTeam.of(id));
      },
      onError: (failure) =>
        toast({
          variant: 'destructive',
          title: t('create-failed', 'Could not make it'),
          description: messageOf(failure),
        }),
    }),
  );

  const hire = ({ name, look }: HireDraft) =>
    create.mutate({
      name: name.trim(),
      instructions: '',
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

  return { hire, pending: create.isPending };
};
