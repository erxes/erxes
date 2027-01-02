import {
  type Icon as TabIcon,
  IconBrain,
  IconFolder,
  IconGitBranch,
  IconX,
} from '@tabler/icons-react';
import { cn, TabButton } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ARTIFACT_ICONS } from '../artifacts/artifactParts';
import { FileIcon } from '../files/FileIcon';
import { useSubagent } from '../useSubagents';
import { LiveDot } from '../works/AgentSteps';
import { useSidepanel } from './sidepanelContext';
import type { SidepanelTab } from './sidepanelTabModel';

/** Scrolls the tab in front into sight when the tabs overflow. */
const reveal = (node: HTMLElement | null) =>
  node?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

const TabFrame = ({ tab, icon, title }: { tab: SidepanelTab; icon: ReactNode; title: string }) => {
  const { t } = useTranslation('assistant');
  const { active, show, closeTab } = useSidepanel();
  const front = active?.id === tab.id;

  return (
    <TabButton
      ref={front ? reveal : undefined}
      render={<div />}
      active={front}
      split
      size="sm"
      className="group/tab max-w-44"
    >
      <button
        type="button"
        title={tab.kind === 'file' ? tab.path : title}
        aria-pressed={front}
        onClick={() => show(tab)}
        className="flex h-full min-w-0 items-center gap-1.5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {icon}
        <span className="truncate">{title}</span>
      </button>
      <button
        type="button"
        aria-label={t('sidepanel.close-tab', 'Close {{title}}', { title })}
        onClick={() => closeTab(tab.id)}
        className={cn(
          '-mr-1 ml-1 flex size-4 shrink-0 items-center justify-center rounded-sm outline-none group-hover/tab:opacity-100 pointer-coarse:opacity-100 hover:bg-foreground/10 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50',
          !front && 'opacity-0',
        )}
      >
        <IconX aria-hidden className="size-3" />
      </button>
    </TabButton>
  );
};

const SubagentTab = ({ tab }: { tab: Extract<SidepanelTab, { kind: 'subagent' }> }) => {
  const { t } = useTranslation('assistant');
  const row = useSubagent(tab.threadId, tab.conversationId);

  return (
    <TabFrame
      tab={tab}
      icon={
        row?.status === 'working' ? (
          <span className="flex size-4 shrink-0 items-center justify-center">
            <LiveDot />
          </span>
        ) : (
          <IconGitBranch aria-hidden />
        )
      }
      title={row?.title ?? t('subagent.untitled', 'Sub-agent')}
    />
  );
};

const IconTab = ({
  tab,
  icon: Icon,
  title,
}: {
  tab: SidepanelTab;
  icon: TabIcon;
  title: string;
}) => <TabFrame tab={tab} icon={<Icon aria-hidden />} title={title} />;

const OneTab = ({ tab }: { tab: SidepanelTab }) => {
  const { t } = useTranslation('assistant');

  switch (tab.kind) {
    case 'files':
      return <IconTab tab={tab} icon={IconFolder} title={t('files.title', 'Files')} />;
    case 'subagents':
      return (
        <IconTab tab={tab} icon={IconGitBranch} title={t('sidepanel.subagents', 'Sub-agents')} />
      );
    case 'memory':
      return <IconTab tab={tab} icon={IconBrain} title={t('sidepanel.memory', 'Memory')} />;
    case 'file':
      return (
        <TabFrame
          tab={tab}
          icon={<FileIcon path={tab.path} />}
          title={tab.path.slice(tab.path.lastIndexOf('/') + 1)}
        />
      );
    case 'subagent':
      return <SubagentTab tab={tab} />;
    case 'artifact':
      return <IconTab tab={tab} icon={ARTIFACT_ICONS[tab.format]} title={tab.title} />;
  }
};

/** What the panel holds open, each a click from the front and closed by its own button. */
export const SidepanelTabs = () => {
  const { t } = useTranslation('assistant');
  const { tabs } = useSidepanel();

  return (
    <ul
      aria-label={t('sidepanel.tabs', 'Open in the side panel')}
      className="flex min-w-0 items-center gap-0.5 overflow-x-auto hide-scroll"
    >
      {tabs.map((tab) => (
        <li key={tab.id} className="shrink-0">
          <OneTab tab={tab} />
        </li>
      ))}
    </ul>
  );
};
