import { orpc } from '@erxes/core-contract/client';
import { IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Spinner, useConfirm } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { EditableAgentBloub } from '~/modules/assistant/AgentBloub';
import { type Brief, BriefFields } from './AgentFields';
import { AgentOptions } from './AgentOptions';
import { AgentPluginSections } from './AgentPluginParts';
import { type SavedAgent, useRefreshAgent } from './savedAgent';
import { useFailed } from './useFailed';
import { useSaveAgent } from './useSaveAgent';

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

/** Its brief, what it runs on and may do, and what each plugin sets for it. */
export const AgentSetup = ({ agent }: { agent: SavedAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  const [draft, setDraft] = useState<Brief>(() => ({
    name: agent.name,
    instructions: agent.instructions,
  }));

  const { pending, change } = useSaveAgent(agent);
  const { name, instructions } = draft;
  const changed = name !== agent.name || instructions !== agent.instructions;

  return (
    <div className="space-y-4">
      <BriefFields
        draft={draft}
        team={agent.inTeam}
        face={<EditableAgentBloub agent={agent} canManage size="lg" />}
        onChange={setDraft}
      >
        <div className="flex justify-end">
          <Button
            disabled={pending || !changed || !name.trim() || !instructions.trim()}
            onClick={() => change({ name, instructions })}
          >
            {pending && <Spinner size="sm" />}
            {t('save', 'Save')}
          </Button>
        </div>
      </BriefFields>
      <AgentOptions saved={agent} />
      <AgentPluginSections agentId={agent.id} />
      <DeleteAgent agent={agent} />
    </div>
  );
};
