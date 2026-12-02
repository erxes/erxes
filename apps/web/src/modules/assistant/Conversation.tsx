import { IconAlertTriangle, IconCoins } from '@tabler/icons-react';
import { Alert, Button, buttonVariants, cn, Spinner } from 'erxes-ui';
import { use, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError, messageOf } from '@erxes/core-contract/client';
import { usePlan } from '~/modules/saas/usePlan';
import { AgentBar, AgentDown, AgentHero, AgentOff, AgentRefused } from './AgentParts';
import type { AssistantTab } from './assistantState';
import { type ChatAgent, ChatAgentContext, useChatAgent } from './chatAgent';
import { Composer } from './Composer';
import { EmptyHero, KeyNotice, Suggestions } from './EmptyState';
import { usePageContext } from './PageContextChip';
import { Transcript, WorkingRow } from './Transcript';
import type { TranscriptFailure } from './runFailure';
import type { AssistantTabs } from './useAssistantTabs';
import { useConversation } from './useConversation';

const ChatFailure = ({
  message,
  action,
}: {
  message: string;
  action?: { label: string; onClick: () => void };
}) => {
  const { t } = useTranslation('assistant');

  return (
    <Alert variant="destructive">
      <IconAlertTriangle />
      <Alert.Title>{t('failed', 'The reply stopped')}</Alert.Title>
      <Alert.Description>
        <p>{message}</p>
        {action && (
          <Button className="mt-1 self-start" size="sm" onClick={action.onClick}>
            {action.label}
          </Button>
        )}
      </Alert.Description>
    </Alert>
  );
};

const OutOfCredits = ({ buyUrl }: { buyUrl: string | null }) => {
  const { t } = useTranslation('assistant');
  const plan = usePlan();
  const href = buyUrl ?? plan.data?.manageUrl;

  return (
    <Alert variant="warning">
      <IconCoins />
      <Alert.Title>{t('credits.out', 'Out of AI credits')}</Alert.Title>
      {href && (
        <Alert.Description>
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants({ size: 'sm' }), 'mt-1 self-start')}
          >
            {t('credits.buy', 'Buy credits')}
          </a>
        </Alert.Description>
      )}
    </Alert>
  );
};

const RunFailure = ({ failure }: { failure: TranscriptFailure }) =>
  failure.kind === 'credits' ? (
    <OutOfCredits buyUrl={failure.buyUrl} />
  ) : (
    <ChatFailure message={failure.message} />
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

const TranscriptFooter = ({ view }: { view: ReturnType<typeof useConversation> }) => {
  const { t } = useTranslation('assistant');
  const { transcript, watch } = view;

  return (
    <>
      {view.busy && transcript.messages.at(-1)?.role !== 'assistant' && (
        <WorkingRow label={t('working', 'Working on it…')} />
      )}
      {transcript.failure && <RunFailure failure={transcript.failure} />}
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
  context,
  empty,
  open,
}: {
  view: View;
  agent: ChatAgent | null;
  context: PageContext;
  empty: boolean;
  open: boolean;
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
        model={view.model}
        agentName={agent?.name ?? null}
        busy={view.busy}
        block={view.block}
        page={context.page}
        onHidePage={context.hide}
        onSend={view.send}
        onStop={view.stop}
      />
    )}
  </div>
);

const AgentBelow = ({ noKey }: { noKey: boolean }) => (
  <div className="flex min-h-0 flex-1 flex-col items-center px-4 pt-2 pb-6">
    {noKey && (
      <div className="w-full max-w-3xl">
        <KeyNotice />
      </div>
    )}
  </div>
);

export const Conversation = ({
  tab,
  tabs,
  open,
}: {
  tab: AssistantTab;
  tabs: AssistantTabs;
  open: boolean;
}) => {
  const { t } = useTranslation('assistant');
  const context = usePageContext();
  const view = useConversation(tab, tabs, open, context.page);
  const { model, transcript } = view;
  const agent = useChatAgent(view.agent);
  const [winking, setWinking] = useState(false);

  if (isApiError(view.thread.error, 'NOT_FOUND')) {
    return (
      <Centered>
        <p>{t('gone', 'This conversation was deleted.')}</p>
        <Button variant="outline" size="sm" onClick={() => tabs.closeTab(tab.key)}>
          {t('close-tab-short', 'Close tab')}
        </Button>
      </Centered>
    );
  }

  if (!view.loaded) {
    return (
      <Centered>
        <Spinner />
      </Centered>
    );
  }

  const empty =
    transcript.messages.length === 0 && !view.busy && !view.sendError && !view.watch.error;

  const hero = agent ? <AgentHero agent={agent} /> : <EmptyHero winking={winking} />;

  return (
    <ChatAgentContext value={agent}>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {!empty && agent && <AgentBar agent={agent} threadId={tab.threadId} />}
        {empty ? (
          hero
        ) : (
          <Transcript
            messages={transcript.messages}
            footer={<TranscriptFooter view={view} />}
            actions={view.actions}
          />
        )}
        <ChatFoot view={view} agent={agent} context={context} empty={empty} open={open} />
        {empty && agent && <AgentBelow noKey={model.noKey} />}
        {empty && !agent && (
          <Suggestions
            noKey={model.noKey}
            record={context.page?.record?.type ?? null}
            onWink={setWinking}
            onPick={(text) =>
              view.send({ text, mentions: [], page: context.page, files: [], selections: [] })
            }
          />
        )}
      </div>
    </ChatAgentContext>
  );
};
