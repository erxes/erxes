import { IconArrowsMaximize, IconArrowsMinimize, IconX } from '@tabler/icons-react';
import { Spinner } from 'erxes-ui';
import { Activity, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { lazyNamed } from '~/lib/lazyNamed';
import type { CanvasFile } from '../artifacts/ArtifactCanvas';
import { IconAction } from '../IconAction';
import { SubagentSessionView } from '../SubagentSessionView';
import { AddPanelMenu } from './AddPanelMenu';
import { useSidepanel } from './sidepanelContext';
import { SidepanelTabs } from './SidepanelTabs';
import { artifactTab, fileTab, type SidepanelTab } from './sidepanelTabModel';
import { SubagentsPanel } from './SubagentsPanel';

// Each kind of panel loads when it first opens.
const AgentFilesView = lazyNamed(() => import('../files/AgentFilesView'), 'AgentFilesView');

const FilePanel = lazyNamed(() => import('../files/FilePanel'), 'FilePanel');

const MemoryPanel = lazyNamed(() => import('./MemoryPanel'), 'MemoryPanel');

const ArtifactCanvas = lazyNamed(() => import('../artifacts/ArtifactCanvas'), 'ArtifactCanvas');

const Loading = () => (
  <div className="flex flex-1 items-center justify-center">
    <Spinner />
  </div>
);

export interface SidepanelChat {
  threadId: string | null;
  /** The AI employee the chat is with, whose files the panel shows; the assistant's without one. */
  actsAs: string | undefined;
  agentName: string;
  /** The files the chat's replies made. */
  artifacts: CanvasFile[];
}

/** What the width button does, where the panel sits beside the chat. */
export interface SidepanelWidth {
  expanded: boolean;
  toggle: () => void;
}

const TopBar = ({ chat, width }: { chat: SidepanelChat | null; width: SidepanelWidth | null }) => {
  const { t } = useTranslation('assistant');
  const { close } = useSidepanel();

  return (
    <div className="flex h-10 shrink-0 items-center gap-1 border-b bg-background px-2">
      <div className="flex min-w-0 flex-1 items-center gap-0.5">
        <SidepanelTabs />
        {chat && (
          <AddPanelMenu threadId={chat.threadId} actsAs={chat.actsAs} artifacts={chat.artifacts} />
        )}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        {width && (
          <IconAction
            label={
              width.expanded
                ? t('sidepanel.narrow', 'Make the panel narrower')
                : t('sidepanel.widen', 'Make the panel wider')
            }
            onClick={width.toggle}
          >
            {width.expanded ? <IconArrowsMinimize /> : <IconArrowsMaximize />}
          </IconAction>
        )}
        <IconAction label={t('sidepanel.close', 'Close side panel')} onClick={close}>
          <IconX />
        </IconAction>
      </div>
    </div>
  );
};

const Panel = ({ tab, chat }: { tab: SidepanelTab; chat: SidepanelChat | null }) => {
  const { show, closeTab } = useSidepanel();

  if (tab.kind === 'file') {
    return <FilePanel actsAs={tab.actsAs} fileId={tab.fileId} onDeleted={() => closeTab(tab.id)} />;
  }

  if (!chat) return null;

  const { threadId, actsAs, agentName, artifacts } = chat;

  switch (tab.kind) {
    case 'files':
      return (
        <AgentFilesView
          key={actsAs}
          actsAs={actsAs}
          agentName={agentName}
          onOpen={(file) => show(fileTab(file, actsAs))}
        />
      );
    case 'subagents':
      return <SubagentsPanel threadId={threadId} />;
    case 'memory':
      return <MemoryPanel actsAs={actsAs} />;
    case 'subagent':
      return <SubagentSessionView threadId={tab.threadId} conversationId={tab.conversationId} />;
    case 'artifact': {
      const shown = artifacts.find(({ key }) => key === tab.key);

      return shown ? (
        <ArtifactCanvas
          files={artifacts}
          shown={shown}
          onShow={(file) => show(artifactTab(tab.threadId, file))}
        />
      ) : (
        <Loading />
      );
    }
  }
};

/**
 * The panel beside a chat: its files, its sub-agents and what its replies made, each in a tab. The
 * file tree keeps its folded folders and its search while another tab is in front.
 */
export const WorkspaceSidepanel = ({
  chat,
  width,
}: {
  chat: SidepanelChat | null;
  width: SidepanelWidth | null;
}) => {
  const { tabs, active } = useSidepanel();

  return (
    <div className="flex size-full min-w-0 flex-col bg-background">
      <TopBar chat={chat} width={width} />
      {tabs
        .filter((tab) => tab.kind === 'files' || tab.id === active?.id)
        .map((tab) => (
          <Activity key={tab.id} mode={tab.id === active?.id ? 'visible' : 'hidden'}>
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <Suspense fallback={<Loading />}>
                <Panel tab={tab} chat={chat} />
              </Suspense>
            </div>
          </Activity>
        ))}
    </div>
  );
};
