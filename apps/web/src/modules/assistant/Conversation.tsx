import { Button, cn, Spinner } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError } from '@erxes/core-contract/client';
import { AgentBar, AgentOff } from './AgentParts';
import { type AssistantTab, assistantWelcomeTabState } from './assistantState';
import { BlankBelow, BlankHero } from './BlankChat';
import {
  type ChatAgent,
  ChatAgentContext,
  madeChatAgent,
  type TeamAgent,
  useChatAgent,
} from './chatAgent';
import { CompactWelcome } from './CompactWelcome';
import { Composer, type ComposerBlock } from './Composer';
import { useFileDrop } from './useFileDrop';
import { DropOverlay } from './ComposerAttachments';
import { usePageContext } from './PageContextChip';
import { ChangesContext } from './changes/useChanges';
import { SharedChatContext, useChatEmployee, useChatSharing } from './sharedChat';
import { SubagentSessions } from './SubagentLink';
import { Transcript } from './Transcript';
import { TranscriptFooter } from './TranscriptFooter';
import { type Attachments, useAttachments } from './useAttachments';
import { useConversation } from './useConversation';
import { useThread } from './useThread';
import { WaitingMessages } from './WaitingMessages';

const Centered = ({ children }: { children: React.ReactNode }) => (
  <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm">
    {children}
  </div>
);

type View = ReturnType<typeof useConversation>;

type PageContext = ReturnType<typeof usePageContext>;

const ChatFoot = ({
  view,
  agent,
  name,
  block,
  context,
  attachments,
  empty,
  open,
  compact,
  roomy,
  canPick,
}: {
  view: View;
  agent: ChatAgent | null;
  /** Who the message is to, when it is not the assistant. */
  name: string | null;
  block: ComposerBlock;
  context: PageContext;
  attachments: Attachments;
  empty: boolean;
  open: boolean;
  compact: boolean;
  roomy: boolean;
  canPick: boolean;
}) => (
  <div
    className={cn(
      'relative',
      compact ? 'px-4 pb-4 pt-1' : 'px-3 pb-3',
      !empty &&
        !compact &&
        'before:pointer-events-none before:absolute before:inset-x-0 before:-top-8 before:h-8 before:bg-linear-to-t before:from-background before:to-transparent',
    )}
  >
    {agent?.off ? (
      <AgentOff agent={agent} />
    ) : (
      <Composer
        open={open}
        place={compact ? 'tile' : 'chat'}
        roomy={roomy}
        canPick={canPick}
        model={view.actsAs ? null : view.model}
        agentName={name}
        busy={view.busy}
        block={block}
        blockShown={empty}
        page={context.page}
        attachments={attachments}
        onHidePage={context.hide}
        onSend={view.send}
        onStop={view.stop}
        addsWhileBusy={view.addsWhileBusy}
      />
    )}
  </div>
);

const Gone = ({ onPage, onGone }: { onPage: boolean; onGone: () => void }) => {
  const { t } = useTranslation('assistant');

  return (
    <Centered>
      <p>{t('gone', 'This conversation was deleted.')}</p>
      <Button variant="outline" size="sm" onClick={onGone}>
        {onPage ? t('new-chat', 'New chat') : t('close-tab-short', 'Close tab')}
      </Button>
    </Centered>
  );
};

/** The whole chat takes dropped files; while files are dragged, report frames let the drop through. */
const useChatDrop = (enabled: boolean) => {
  const attachments = useAttachments();
  const { over, dragging, onDragOver, onDragLeave, onDrop } = useFileDrop(attachments.add, enabled);

  return {
    attachments,
    over,
    zone: { 'data-dragging': dragging || undefined, onDragOver, onDragLeave, onDrop },
  };
};

/**
 * The page a message carries. An AI employee's own page is no context for it, and neither is the
 * page a chat is drawn on (`onPage`), unless a record is open beside it.
 */
const useSentPage = (teamAgent: TeamAgent | null, onPage: boolean): PageContext => {
  const { page, hide } = usePageContext();
  const useless = teamAgent !== null || (onPage && !page?.record);

  return { page: useless ? null : page, hide };
};

/** Who the chat is with when it is not the assistant, for its transcript and its errors. */
const useTalker = (agent: ChatAgent | null, teamAgent: TeamAgent | null) => {
  const { t } = useTranslation('assistant');

  return agent ?? (teamAgent && madeChatAgent(teamAgent, t('employee.role', 'AI employee')));
};

/** What the rows of a transcript know of their chat. */
const ChatScope = ({
  threadId,
  shared,
  tell,
  children,
}: {
  threadId: string | null;
  shared: React.ComponentProps<typeof SharedChatContext>['value'];
  tell: (text: string) => void;
  children: React.ReactNode;
}) => (
  <SubagentSessions threadId={threadId}>
    <SharedChatContext value={shared}>
      <ChangesContext value={threadId ? { threadId, tell } : null}>{children}</ChangesContext>
    </SharedChatContext>
  </SubagentSessions>
);

interface ConversationProps {
  tab: AssistantTab;
  open: boolean;
  /** On a page, which greets a blank chat with its own welcome; else the side panel. */
  onPage: boolean;
  /** In a tile of a page: a short welcome, the box always at the foot, and no page picker. */
  compact?: boolean;
  onThreadId: (threadId: string) => void;
  onGone: () => void;
}

export const Conversation = ({
  tab,
  open,
  onPage,
  compact = false,
  onThreadId,
  onGone,
}: ConversationProps) => {
  const thread = useThread(tab.threadId);
  const teamAgent = useChatEmployee(thread.data?.actsAs);
  const context = useSentPage(teamAgent, onPage);
  const view = useConversation({ tab, onThreadId, open, page: context.page, takesAsks: !compact });
  const { transcript } = view;
  const agent = useChatAgent(view.agent);
  const talker = useTalker(agent, teamAgent);
  const shared = useChatSharing(view.thread.data, teamAgent);
  const block = view.block;
  const [winking, setWinking] = useState(false);
  const welcomeTab = useAtomValue(assistantWelcomeTabState);
  const { attachments, over, zone } = useChatDrop(view.loaded && block === null && !agent?.off);

  if (isApiError(view.thread.error, 'NOT_FOUND')) return <Gone onPage={onPage} onGone={onGone} />;

  if (!view.loaded) {
    return (
      <Centered>
        <Spinner />
      </Centered>
    );
  }

  const empty =
    transcript.messages.length === 0 && !view.busy && !view.sendError && !view.watch.error;

  const blank = { agent, onPage, firstRun: tab.key === welcomeTab };
  const starters = { noKey: block === 'no-key', onWink: setWinking, onPick: view.actions.onAsk };

  return (
    <ChatAgentContext value={talker}>
      <div
        {...zone}
        className="relative flex min-h-0 min-w-0 flex-1 flex-col data-dragging:[&_iframe]:pointer-events-none"
      >
        <DropOverlay shown={over} />
        {!empty && agent && <AgentBar agent={agent} threadId={tab.threadId} />}
        {!empty && (
          <ChatScope threadId={tab.threadId} shared={shared} tell={view.actions.onAsk}>
            <Transcript
              messages={transcript.messages}
              history={view.history}
              footer={
                <>
                  <TranscriptFooter view={view} />
                  <WaitingMessages threadId={tab.threadId} waiting={transcript.waiting} />
                </>
              }
              actions={view.actions}
            />
          </ChatScope>
        )}
        {empty && compact && <CompactWelcome {...starters} winking={winking} />}
        {empty && !compact && <BlankHero {...blank} winking={winking} />}
        <ChatFoot
          view={view}
          agent={agent}
          name={talker?.name ?? null}
          block={block}
          context={context}
          attachments={attachments}
          empty={empty}
          open={open}
          compact={compact}
          roomy={empty && !agent && onPage && !compact}
          canPick={!onPage && !compact}
        />
        {empty && !compact && (
          <BlankBelow {...blank} {...starters} record={context.page?.record?.type ?? null} />
        )}
      </div>
    </ChatAgentContext>
  );
};
