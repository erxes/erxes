import { IconArrowLeft, IconPlus, IconSparkles } from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  Command,
  IconTip,
  PageContainer,
  PageHeader,
  Spinner,
} from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { parseAsString, useQueryStates } from 'nuqs';
import { Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { paths } from '~/lib/paths';
import {
  assistantOpenState,
  ChatAgentRef,
  openAgentAction,
  openThreadAction,
  wantComposerFocus,
} from './assistantState';
import { lazyNamed } from '~/lib/lazyNamed';
import { PluginBadge } from './AgentParts';
import { HistoryList } from './HistoryDialog';
import { ThreadActions } from './ThreadActions';
import { useAssistantTabs } from './useAssistantTabs';
import { useTabTitle } from './useThread';

const cameFrom = z.object({ from: z.string().startsWith('/') });

const Conversation = lazyNamed(() => import('./Conversation'), 'Conversation');

const ChatsRail = ({ tabs }: { tabs: ReturnType<typeof useAssistantTabs> }) => {
  const { t } = useTranslation('assistant');

  return (
    <nav
      aria-label={t('history', 'Conversations')}
      className="flex w-64 shrink-0 flex-col gap-2 border-r bg-sidebar p-2 max-md:hidden"
    >
      <Button
        onClick={() => {
          wantComposerFocus();
          tabs.newChat();
        }}
      >
        <IconPlus />
        {t('new-chat', 'New chat')}
      </Button>
      <Command className="min-h-0 flex-1">
        <Command.Input placeholder={t('search-history', 'Search conversations')} />
        <Command.List className="max-h-none flex-1">
          <HistoryList onOpen={tabs.openThread} />
        </Command.List>
      </Command>
    </nav>
  );
};

const LINKS = { thread: parseAsString, agent: parseAsString, instance: parseAsString };

/** Opens what the address names, then clears it: a thread, or a blank chat with a plugin's agent. */
const useLinkedChat = () => {
  const [linked, setLinked] = useQueryStates(LINKS);
  const openThread = useSetAtom(openThreadAction);
  const openAgent = useSetAtom(openAgentAction);

  useEffect(() => {
    if (!linked.thread && !linked.agent) return;

    const [plugin, agentKey] = linked.agent?.split('.') ?? [];
    const agent = ChatAgentRef.safeParse({ plugin, agentKey, instance: linked.instance });

    if (linked.thread) openThread(linked.thread);
    else if (agent.success) openAgent(agent.data);

    void setLinked(null);
  }, [linked, openThread, openAgent, setLinked]);
};

export const AssistantPage = () => {
  const { t } = useTranslation('assistant');
  const tabs = useAssistantTabs();
  const setPanelOpen = useSetAtom(assistantOpenState);
  const { title, agent } = useTabTitle(tabs.active ?? { key: '', threadId: null });

  const navigate = useNavigate();
  const from = cameFrom.safeParse(useLocation().state).data?.from ?? paths.home;

  useEffect(() => setPanelOpen(false), [setPanelOpen]);

  useLinkedChat();

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <IconTip label={t('back', 'Back')}>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('back', 'Back')}
              onClick={() => {
                void navigate(from);
                setPanelOpen(true);
              }}
            >
              <IconArrowLeft />
            </Button>
          </IconTip>
          <AppBreadcrumb
            items={[
              { label: t('title', 'Assistant'), to: paths.assistant, icon: IconSparkles },
              { label: title, to: paths.assistant },
            ]}
          />
          {agent && <PluginBadge agent={agent} />}
        </PageHeader.Start>
        <PageHeader.End>
          <ThreadActions
            threadId={tabs.active?.threadId ?? null}
            onCloseTab={() => tabs.active && tabs.closeTab(tabs.active.key)}
            onDeleted={tabs.forgetThread}
          />
        </PageHeader.End>
      </PageHeader>
      <div className="flex min-h-0 flex-1">
        <ChatsRail tabs={tabs} />
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center">
              <Spinner />
            </div>
          }
        >
          {tabs.active && <Conversation key={tabs.active.key} tab={tabs.active} tabs={tabs} open />}
        </Suspense>
      </div>
    </PageContainer>
  );
};
