import { isApiError, messageOf } from '@erxes/core-contract/client';
import { cn } from 'erxes-ui';
import { use } from 'react';
import { useTranslation } from 'react-i18next';
import { AgentByline, BESIDE_FACE } from './AgentByline';
import { AgentDown, AgentRefused } from './AgentParts';
import { ChatAgentContext } from './chatAgent';
import { KeyNotice } from './EmptyState';
import { ChatFailure, OutOfCredits } from './RunNotices';
import type { TranscriptFailure } from './runFailure';
import { useSharedChat } from './sharedChat';
import { WorkingRow } from './Transcript';
import type { useConversation } from './useConversation';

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

type FooterView = Pick<
  ReturnType<typeof useConversation>,
  'busy' | 'transcript' | 'watch' | 'sendError' | 'retry'
>;

/** Under a chat's last message: that it works on a reply, or why the reply did not come. */
export const TranscriptFooter = ({ view }: { view: FooterView }) => {
  const { t } = useTranslation('assistant');
  const { transcript, watch } = view;
  const shared = useSharedChat();

  return (
    <>
      {view.busy && transcript.messages.at(-1)?.role !== 'assistant' && (
        <div className={cn('flex flex-col gap-2', shared && BESIDE_FACE)}>
          <AgentByline />
          <WorkingRow label={t('working', 'Working on it…')} />
        </div>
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
