import type { AgentSettings } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Spinner, useConfirm, useToast } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { EditableAgentBloub } from '~/modules/assistant/AgentBloub';
import { BriefFields } from './AgentFields';
import { AgentMoreOptions } from './AgentMoreOptions';
import { AgentPluginSections } from './AgentPluginParts';
import { type SavedAgent, useRefreshAgent } from './savedAgent';
import { useFailed } from './useFailed';

const DeleteAgent = ({ agent }: { agent: SavedAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const navigate = useNavigate();
  const refresh = useRefreshAgent(agent.id);
  const { confirm } = useConfirm();

  const remove = useMutation(
    orpc.agents.remove.mutationOptions({
      onSuccess: () => {
        void refresh();
        void navigate(paths.home);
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

/** Its job: the brief, the folded options, and what each plugin sets for it. */
export const AgentSetup = ({ agent }: { agent: SavedAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { toast } = useToast();
  const refresh = useRefreshAgent(agent.id);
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
      <BriefFields
        draft={draft}
        face={<EditableAgentBloub agent={agent} canManage size="lg" />}
        onChange={setDraft}
      />
      <AgentMoreOptions draft={draft} used={agent.usedThisMonth} onChange={setDraft} />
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
      <AgentPluginSections agentId={agent.id} />
    </div>
  );
};
