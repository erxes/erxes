import { IconArrowLeft, IconRefresh } from '@tabler/icons-react';
import { Button, Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { isApiError } from '@erxes/core-contract/client';
import { QueryState } from '~/components/QueryState';
import { AssistantAvatar } from '~/modules/assistant/AssistantAvatar';
import { TranscriptFooter } from '~/modules/assistant/Conversation';
import { Transcript } from '~/modules/assistant/Transcript';
import type { useConversation } from '~/modules/assistant/useConversation';
import { useSession } from '~/modules/auth/session';
import { ONBOARDING_NS } from '../i18n';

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

const progressTitle = (view: View, running: boolean) => {
  if (running) return 'setting-up';

  return view.sendError || view.watch.error || view.transcript.failure ? 'setup-stopped' : 'set-up';
};

export const SetupProgress = ({
  view,
  threadId,
  running,
  onResume,
  onReset,
}: {
  view: View;
  threadId: string | null;
  running: boolean;
  onResume: () => void;
  onReset: () => void;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { organization } = useSession();
  const blocked = unavailable(view, threadId, onReset);

  if (blocked) return blocked;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <AssistantAvatar size={28} follow />
        <h2 className="flex-1 text-sm font-semibold">
          {t(progressTitle(view, running), { organization: organization.name })}
        </h2>
        {threadId === null && view.sendError && (
          <Button variant="ghost" size="sm" onClick={onReset}>
            <IconArrowLeft />
            {t('edit-answers')}
          </Button>
        )}
      </header>
      <Transcript
        messages={view.transcript.messages.filter((message) => message.role !== 'user')}
        footer={<TranscriptFooter view={view} resume={{ label: t('resume'), onClick: onResume }} />}
        actions={view.actions}
      />
    </div>
  );
};
