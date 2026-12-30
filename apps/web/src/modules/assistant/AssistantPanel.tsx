import { RecordOpenerProvider } from 'erxes-ui';
import { useAtom, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { useRecordPageNavigation } from '~/modules/side-panel/panelNavigation';
import {
  recordPagePath,
  usePanelRecordType,
  useRecordHref,
} from '~/modules/side-panel/panelRecordTypes';
import { RecordSidePanel } from '~/modules/side-panel/RecordSidePanel';
import { SidePanelNavigatorContext } from '~/modules/side-panel/recordView';
import { SidePanelRecord } from '~/modules/side-panel/SidePanelLayout';
import { useSidePanel } from '~/modules/side-panel/useSidePanel';
import {
  ASSISTANT_WIDTH,
  type AssistantTab,
  assistantOpenState,
  assistantWidthState,
} from './assistantState';
import { ArtifactThreadContext } from './artifacts/canvasContext';
import { Conversation } from './Conversation';
import { PanelHeader } from './PanelHeader';
import { useAssistantTabs } from './useAssistantTabs';
import { useShownRecords } from './useShownRecords';

/** The assistant page with the panel's open chat: its thread, or a blank chat with its agent. */
const pageOf = (tab: AssistantTab | null) => {
  if (tab?.threadId) return paths.assistantThread(tab.threadId);

  return tab?.agent ? paths.assistantAgent(tab.agent) : paths.assistant;
};

const focusToggle = () => {
  const toggle = document.querySelector('[aria-controls="assistant-panel"]');

  if (toggle instanceof HTMLElement) toggle.focus();
};

/** The panel's open chat, with its thread for the files it publishes. */
const PanelConversation = ({
  tab,
  tabs,
  open,
}: {
  tab: AssistantTab;
  tabs: ReturnType<typeof useAssistantTabs>;
  open: boolean;
}) => (
  <ArtifactThreadContext value={tab.threadId}>
    <Conversation
      tab={tab}
      open={open}
      onPage={false}
      onThreadId={(threadId) => tabs.setThreadId(tab.key, threadId)}
      onGone={() => tabs.closeTab(tab.key)}
    />
  </ArtifactThreadContext>
);

export const AssistantPanel = ({ open }: { open: boolean }) => {
  const { t } = useTranslation('assistant');
  const [width, setWidth] = useAtom(assistantWidthState);
  const setOpen = useSetAtom(assistantOpenState);
  const tabs = useAssistantTabs();
  const shown = useShownRecords();
  const { openNewRecord } = useSidePanel();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { openPage } = useRecordPageNavigation();
  const hrefOf = useRecordHref();
  const { type } = usePanelRecordType(shown.top?.record.contentType ?? '');
  const recordPage = shown.top ? recordPagePath(type, shown.top.record, pathname) : null;
  const chatShown = shown.top === null;
  const active = tabs.active;

  const close = () => {
    setOpen(false);
    focusToggle();
  };

  return (
    <RecordSidePanel
      id="assistant-panel"
      label={t('title', 'Assistant')}
      hidden={!open}
      className="absolute top-12 right-2 bottom-2 z-30 rounded-xl border shadow-xl max-md:fixed max-md:inset-0 max-md:z-50 max-md:w-full max-md:rounded-none max-md:border-0"
      width={width}
      maxWidth={ASSISTANT_WIDTH.max}
      onWidthChange={setWidth}
      expanded={false}
      expandable={Boolean(recordPage)}
      onExpandedChange={() => {
        if (!recordPage || !shown.top) return;

        openPage(recordPage, shown.top.tab);
        shown.navigator?.close();
      }}
    >
      <RecordOpenerProvider
        open={({ tab, ...record }) => shown.show(record, tab)}
        openNew={(contentType, defaults) => openNewRecord(contentType, defaults)}
        current={shown.top?.record ?? null}
        dismiss={shown.dismiss}
        hrefOf={hrefOf}
      >
        <div
          hidden={!chatShown}
          inert={!chatShown}
          className={chatShown ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}
        >
          <PanelHeader
            tabs={tabs}
            onClose={close}
            onExpand={() => {
              setOpen(false);
              void navigate(pageOf(active), { state: { from: `${pathname}${search}` } });
            }}
          />
          {active && (
            <PanelConversation key={active.key} tab={active} tabs={tabs} open={open && chatShown} />
          )}
        </div>
      </RecordOpenerProvider>
      {shown.top && (
        <SidePanelNavigatorContext.Provider value={shown.navigator}>
          <SidePanelRecord
            key={JSON.stringify(shown.top.record)}
            record={shown.top.record}
            onBack={shown.navigator?.back}
            onClose={close}
          />
        </SidePanelNavigatorContext.Provider>
      )}
    </RecordSidePanel>
  );
};
