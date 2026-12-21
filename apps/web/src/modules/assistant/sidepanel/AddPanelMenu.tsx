import { IconFolder, IconGitBranch, IconLayoutBoard, IconPlus } from '@tabler/icons-react';
import { Badge, Button, DropdownMenu, IconTip } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { CanvasFile } from '../artifacts/ArtifactCanvas';
import { useChatSubagents } from '../useSubagents';
import { useSidepanel } from './sidepanelContext';
import { artifactTab, FILES_TAB, SUBAGENTS_TAB, type SidepanelTab } from './sidepanelTabs';

const EmployeeItems = ({
  working,
  onShow,
}: {
  working: number;
  onShow: (tab: SidepanelTab) => void;
}) => {
  const { t } = useTranslation('assistant');

  return (
    <>
      <DropdownMenu.Item onClick={() => onShow(FILES_TAB)}>
        <IconFolder />
        {t('files.title', 'Files')}
      </DropdownMenu.Item>
      <DropdownMenu.Item onClick={() => onShow(SUBAGENTS_TAB)}>
        <IconGitBranch />
        <span className="flex-1">{t('sidepanel.subagents', 'Sub-agents')}</span>
        {working > 0 && (
          <Badge size="sm">{t('sidepanel.working', '{{count}} working', { count: working })}</Badge>
        )}
      </DropdownMenu.Item>
    </>
  );
};

/** The "+" beside the tabs: what else the panel can open for this chat. */
export const AddPanelMenu = ({
  threadId,
  artifacts,
}: {
  threadId: string | null;
  artifacts: CanvasFile[];
}) => {
  const { t } = useTranslation('assistant');
  const { tabs, personal, show } = useSidepanel();
  const subagents = useChatSubagents(personal ? null : threadId).data ?? [];
  const working = subagents.filter(({ status }) => status === 'working').length;
  const made = threadId ? artifacts.map((file) => artifactTab(threadId, file)) : [];
  const closed = made.filter(({ id }) => !tabs.some((tab) => tab.id === id));
  const artifact = (personal ? closed : made).at(-1);
  const label = t('sidepanel.add', 'Add a panel');

  if (personal && !artifact) return null;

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
        {!personal && <EmployeeItems working={working} onShow={show} />}
        {artifact && (
          <DropdownMenu.Item onClick={() => show(artifact)}>
            <IconLayoutBoard />
            {t('sidepanel.artifacts', 'Artifacts')}
          </DropdownMenu.Item>
        )}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};
