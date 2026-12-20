import { Button, cn, Spinner } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { use, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError, messageOf } from '@erxes/core-contract/client';
import { AgentBar, AgentDown, AgentOff, AgentRefused } from './AgentParts';
import { type AssistantTab, assistantWelcomeTabState } from './assistantState';
import { BlankBelow, BlankHero } from './BlankChat';
import {
  type ChatAgent,
  ChatAgentContext,
  madeChatAgent,
  type TeamAgent,
  useChatAgent,
} from './chatAgent';
import { Composer, type ComposerBlock, useFileDrop } from './Composer';
import { DropOverlay } from './ComposerAttachments';
import { KeyNotice } from './EmptyState';
import { usePageContext } from './PageContextChip';
import { Transcript, WorkingRow } from './Transcript';
import type { TranscriptFailure } from './runFailure';
import { ChatFailure, type FailureAction, OutOfCredits } from './RunNotices';
import { type Attachments, useAttachments } from './useAttachments';
import { useConversation } from './useConversation';

const RunFailure = ({
  failure,
  resume,
}: {
  failure: TranscriptFailure;
  resume: FailureAction | undefined;
}) =>
  failure.kind === 'credits' ? (
    <OutOfCredits buyUrl={failure.buyUrl} resume={resume} />
  ) : (
    <ChatFailure message={failure.message} action={resume} />
  );

const SendFailure = ({ error, onRetry }: { error: Error; onRetry: () => void }) => {
  const { t } = useTranslation('assistant');
  const agent = use(ChatAgentContext);

  if (agent && isApiError(error, 'AGENT_REFUSED')) return <AgentRefused agent={agent} />;

  if (agent && (isApiError(error, 'AGENT_RUN_FAILED') || isApiError(error, 'NOT_FOUND'))) {
    return <AgentDown agent={agent} onRetry={onRetry} />;
  }

  if (
    isApiError(error, 'ASSISTANT_NO_CONNECTION') ||
    isApiError(error, 'ASSISTANT_KEY_UNREADABLE')
  ) {
    return <KeyNotice />;
  }

  return (
    <ChatFailure
      message={messageOf(error)}
      action={{ label: t('retry', 'Try again'), onClick: onRetry }}
    />
  );
};

const Centered = ({ children }: { children: React.ReactNode }) => (
  <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm">
    {children}
  </div>
);

export const TranscriptFooter = ({
  view,
  resume,
}: {
  view: ReturnType<typeof useConversation>;
  resume?: FailureAction;
}) => {
  const { t } = useTranslation('assistant');
  const { transcript, watch } = view;

  return (
    <>
      {view.busy && transcript.messages.at(-1)?.role !== 'assistant' && (
        <WorkingRow label={t('working', 'Working on it…')} />
      )}
      {transcript.failure && <RunFailure failure={transcript.failure} resume={resume} />}
      {view.sendError && <SendFailure error={view.sendError} onRetry={view.retry} />}
      {watch.error && (
        <ChatFailure
          message={messageOf(watch.error)}
          action={{
            label: t('reload', 'Reload conversation'),
            onClick: () => void watch.refetch(),
          }}
        />
      )}
    </>
  );
};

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
  roomy: boolean;
  canPick: boolean;
}) => (
  <div
    className={cn(
      'relative px-3 pb-3',
      !empty &&
        'before:pointer-events-none before:absolute before:inset-x-0 before:-top-8 before:h-8 before:bg-linear-to-t before:from-background before:to-transparent',
    )}
  >
    {agent?.off ? (
      <AgentOff agent={agent} />
    ) : (
      <Composer
        open={open}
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

/** An AI employee's own page is no context for it, so only a chat with the assistant sends a page. */
const useSentPage = (teamAgent: TeamAgent | null): PageContext => {
  const { page, hide } = usePageContext();

  return { page: teamAgent ? null : page, hide };
};

/** Who the chat is with when it is not the assistant, for its transcript and its errors. */
const useTalker = (agent: ChatAgent | null, teamAgent: TeamAgent | null) => {
  const { t } = useTranslation('assistant');

  return agent ?? (teamAgent && madeChatAgent(teamAgent, t('employee.role', 'AI employee')));
};

const keyBlock = (view: View, teamAgent: TeamAgent | null): ComposerBlock => {
  if (!teamAgent) return view.block;

  return teamAgent.runsOn ? null : 'no-key';
};

export const Conversation = ({
  tab,
  open,
  onPage,
  teamAgent = null,
  editableAvatar = false,
  onThreadId,
  onGone,
}: {
  tab: AssistantTab;
  open: boolean;
  /** On a page, which greets a blank chat with its own welcome; else the side panel. */
  onPage: boolean;
  /** The AI employee the chat is with, on its page. */
  teamAgent?: TeamAgent | null;
  /** The member may restyle the AI employee from its greeting. */
  editableAvatar?: boolean;
  onThreadId: (threadId: string) => void;
  onGone: () => void;
}) => {
  const context = useSentPage(teamAgent);
  const view = useConversation(tab, onThreadId, open, context.page);
  const { transcript } = view;
  const agent = useChatAgent(view.agent);
  const talker = useTalker(agent, teamAgent);
  const block = keyBlock(view, teamAgent);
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

  const blank = { agent, teamAgent, onPage, firstRun: tab.key === welcomeTab };

  return (
    <ChatAgentContext value={talker}>
      <div
        {...zone}
        className="relative flex min-h-0 min-w-0 flex-1 flex-col data-dragging:[&_iframe]:pointer-events-none"
      >
        <DropOverlay shown={over} />
        {!empty && agent && <AgentBar agent={agent} threadId={tab.threadId} />}
        {empty ? (
          <BlankHero {...blank} editableAvatar={editableAvatar} winking={winking} />
        ) : (
          <Transcript
            messages={transcript.messages}
            history={view.history}
            footer={<TranscriptFooter view={view} />}
            actions={view.actions}
          />
        )}
        <ChatFoot
          view={view}
          agent={agent}
          name={talker?.name ?? null}
          block={block}
          context={context}
          attachments={attachments}
          empty={empty}
          open={open}
          roomy={empty && !agent && onPage}
          canPick={!onPage}
        />
        {empty && (
          <BlankBelow
            {...blank}
            noKey={block === 'no-key'}
            record={context.page?.record?.type ?? null}
            onWink={setWinking}
            onPick={view.actions.onAsk}
          />
        )}
      </div>
    </ChatAgentContext>
  );
};
