import type { Agent, AssistantAppearance } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { avatarOf } from '~/modules/assistant/AgentBloub';
import { useAskEmployee } from '~/modules/home/useAskEmployee';

export interface HireDraft {
  name: string;
  look: AssistantAppearance;
  /** What it starts with, asked in the member's chat with it. Blank for nothing yet. */
  job: string;
}

/** Hires an AI employee, gives it its first job and opens the chat where it answers. */
export const useHire = (role: string) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { toast } = useToast();
  const navigate = useNavigate();
  const client = useQueryClient();
  const ask = useAskEmployee();

  const create = useMutation(
    orpc.agents.create.mutationOptions({
      onSuccess: () => {
        void client.invalidateQueries({ queryKey: orpc.agents.list.key() });
        void client.invalidateQueries({ queryKey: orpc.users.key() });
      },
      onError: (failure) =>
        toast({
          variant: 'destructive',
          title: t('create-failed', 'Could not make it'),
          description: messageOf(failure),
        }),
    }),
  );

  const start = ({ id, userId }: Pick<Agent, 'id' | 'userId'>, job: string) => {
    const to = paths.aiTeam.of(id);

    if (!job || !userId) return void navigate(to);

    ask.mutate(
      { employee: { id: userId, to }, message: { text: job, mentions: [], files: [] } },
      {
        onError: (failure) => {
          toast({
            variant: 'destructive',
            title: t('first-job-failed', 'Hired, but its first job was not sent'),
            description: messageOf(failure),
          });
          void navigate(to);
        },
      },
    );
  };

  const hire = ({ name, look, job }: HireDraft) => {
    create.mutate(
      {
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
      },
      { onSuccess: (agent) => start(agent, job.trim()) },
    );
  };

  return { hire, pending: create.isPending || ask.isPending };
};
