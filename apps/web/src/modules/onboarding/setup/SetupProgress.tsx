import type { AssistantAction } from '@erxes/core-contract';
import { IconRefresh } from '@tabler/icons-react';
import { Button, Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { isApiError } from '@erxes/core-contract/client';
import { QueryState } from '~/components/QueryState';
import { AssistantAvatar } from '~/modules/assistant/AssistantAvatar';
import { useFileDrop } from '~/modules/assistant/Composer';
import { TranscriptFooter } from '~/modules/assistant/Conversation';
import { Transcript } from '~/modules/assistant/Transcript';
import { type TranscriptMessage, userText } from '~/modules/assistant/transcriptRows';
import type { Attachments } from '~/modules/assistant/useAttachments';
import type { useConversation } from '~/modules/assistant/useConversation';
import { useSession } from '~/modules/auth/session';
import { ONBOARDING_NS } from '../i18n';
import { ReplyBar } from './ReplyBar';

type View = ReturnType<typeof useConversation>;

const threadMissing = (view: View, threadId: string | null) =>
  threadId !== null &&
  [view.thread.error, view.watch.error, view.sendError].some((error) =>
    isApiError(error, 'NOT_FOUND'),
  );

const Missing = ({ onReset }: { onReset: () => void }) => {
  const { t } = useTranslation(ONBOARDING_NS);

  return (
    <div
      role="alert"
      className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-sm"
    >
      <p className="text-muted-foreground">{t('thread-missing')}</p>
      <Button variant="outline" size="sm" onClick={onReset}>
        <IconRefresh />
        {t('start-fresh')}
      </Button>
    </div>
  );
};

const unavailable = (view: View, threadId: string | null, onReset: () => void) => {
  if (threadMissing(view, threadId)) return <Missing onReset={onReset} />;

  if (view.thread.isError) {
    return (
      <QueryState query={view.thread} className="m-auto">
        {() => null}
      </QueryState>
    );
  }

  if (!view.loaded) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return null;
};

const progressTitle = (view: View, running: boolean, ready: boolean) => {
  if (running) return 'setting-up';

  if (view.sendError || view.watch.error || view.transcript.failure) return 'setup-stopped';

  return ready ? 'set-up' : 'setup-title';
};

const isStartMessage = (message: TranscriptMessage, startPrompt: string) =>
  message.role === 'user' &&
  userText(message.parts) === startPrompt &&
  !message.parts.some((part) => part.type === 'data-action' || part.type === 'data-files');

export const SetupProgress = ({
  view,
  threadId,
  running,
  ready,
  attachments,
  onSend,
  onResume,
  onReset,
}: {
  view: View;
  threadId: string | null;
  running: boolean;
  ready: boolean;
  attachments: Attachments;
  onSend: (text: string, files: Attachments['files']) => void;
  onResume: () => void;
  onReset: () => void;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { organization } = useSession();
  const { over, onDragOver, onDragLeave, onDrop } = useFileDrop(attachments.add, !running);
  const blocked = unavailable(view, threadId, onReset);

  if (blocked) return blocked;

  const startPrompt = t('ask-start', { organization: organization.name });

  const actions = {
    ...view.actions,
    busy: view.actions.busy || attachments.uploading,
    onAction: (action: AssistantAction, label: string) => {
      view.actions.onAction(action, label, attachments.files);

      if (attachments.files.length > 0) attachments.clear();
    },
  };

  return (
    <div
      data-over={over || undefined}
      className="flex min-h-0 flex-1 flex-col data-over:ring-2 data-over:ring-inset data-over:ring-primary/40"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <AssistantAvatar size={28} follow />
        <h2 className="flex-1 text-sm font-semibold">
          {t(progressTitle(view, running, ready), { organization: organization.name })}
        </h2>
      </header>
      <Transcript
        messages={view.transcript.messages.filter(
          (message) => !isStartMessage(message, startPrompt),
        )}
        footer={<TranscriptFooter view={view} resume={{ label: t('resume'), onClick: onResume }} />}
        actions={actions}
      />
      <ReplyBar attachments={attachments} running={running} onSend={onSend} />
    </div>
  );
};
