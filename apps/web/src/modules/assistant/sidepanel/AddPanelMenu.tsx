import {
  IconBrain,
  IconFolder,
  IconGitBranch,
  IconLayoutBoard,
  IconPlus,
} from '@tabler/icons-react';
import { Badge, Button, DropdownMenu, IconTip } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useCan } from '~/modules/auth/session';
import type { CanvasFile } from '../artifacts/ArtifactCanvas';
import { useChatSubagents } from '../useSubagents';
import { useSidepanel } from './sidepanelContext';
import { artifactTab, FILES_TAB, MEMORY_TAB, SUBAGENTS_TAB } from './sidepanelTabModel';

/** The "+" beside the tabs: what else the panel can open for this chat. */
export const AddPanelMenu = ({
  threadId,
  actsAs,
  artifacts,
}: {
  threadId: string | null;
  actsAs: string | undefined;
  artifacts: CanvasFile[];
}) => {
  const { t } = useTranslation('assistant');
  const { show } = useSidepanel();
  const subagents = useChatSubagents(threadId).data ?? [];
  const seesMemory = useCan()('assistant.manage') || !actsAs;
  const working = subagents.filter(({ status }) => status === 'working').length;
  const latest = artifacts.at(-1);
  const label = t('sidepanel.add', 'Add a panel');

  return (
    <DropdownMenu>
      <IconTip label={label}>
        <DropdownMenu.Trigger
          aria-label={label}
          render={<Button variant="ghost" size="icon" tone="muted" className="shrink-0" />}
        >
          <IconPlus />
        </DropdownMenu.Trigger>
      </IconTip>
      <DropdownMenu.Content align="start" className="min-w-44">
        <DropdownMenu.Item onClick={() => show(FILES_TAB)}>
          <IconFolder />
          {t('files.title', 'Files')}
        </DropdownMenu.Item>
        <DropdownMenu.Item onClick={() => show(SUBAGENTS_TAB)}>
          <IconGitBranch />
          <span className="flex-1">{t('sidepanel.subagents', 'Sub-agents')}</span>
          {working > 0 && (
            <Badge size="sm">
              {t('sidepanel.working', '{{count}} working', { count: working })}
            </Badge>
          )}
        </DropdownMenu.Item>
        {seesMemory && (
          <DropdownMenu.Item onClick={() => show(MEMORY_TAB)}>
            <IconBrain />
            {t('sidepanel.memory', 'Memory')}
          </DropdownMenu.Item>
        )}
        {threadId && latest && (
          <DropdownMenu.Item onClick={() => show(artifactTab(threadId, latest))}>
            <IconLayoutBoard />
            {t('sidepanel.artifacts', 'Artifacts')}
          </DropdownMenu.Item>
        )}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};
