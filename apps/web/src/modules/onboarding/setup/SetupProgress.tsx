import {
  IconBuildingStore,
  IconBriefcase,
  IconChartFunnel,
  IconHeadset,
  IconRefresh,
  type Icon,
} from '@tabler/icons-react';
import { Button, Spinner } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError } from '@erxes/core-contract/client';
import { QueryState } from '~/components/QueryState';
import { AssistantAvatar } from '~/modules/assistant/AssistantAvatar';
import { Composer, type ComposerMessage } from '~/modules/assistant/Composer';
import { TranscriptFooter } from '~/modules/assistant/Conversation';
import { Transcript } from '~/modules/assistant/Transcript';
import type { useConversation } from '~/modules/assistant/useConversation';
import { useSession } from '~/modules/auth/session';
import { ONBOARDING_NS } from '../i18n';
import { FOCUS_AREAS, type FocusArea, focusAbout } from '../setupPrompt';

type View = ReturnType<typeof useConversation>;

const WELCOME_PAGE = { path: '/welcome' };

const FOCUS_ICONS: Record<FocusArea, Icon> = {
  sales: IconChartFunnel,
  support: IconHeadset,
  commerce: IconBuildingStore,
  agency: IconBriefcase,
};

const FocusCards = ({
  disabled,
  onPick,
}: {
  disabled: boolean;
  onPick: (focus: FocusArea) => void;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);

  return (
    <ul className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
      {FOCUS_AREAS.map((focus) => {
        const FocusIcon = FOCUS_ICONS[focus];

        return (
          <li key={focus}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(focus)}
              className="flex w-full items-start gap-3 rounded-xl border bg-background p-3 text-left transition-colors hover:border-primary/50 hover:bg-accent disabled:opacity-50"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary-text">
                <FocusIcon className="size-4" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-medium">{t(`focus-${focus}`)}</span>
                <span className="text-xs text-muted-foreground">{t(`focus-${focus}-hint`)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
};

const Hero = ({ disabled, onPick }: { disabled: boolean; onPick: (focus: FocusArea) => void }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { organization } = useSession();

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 overflow-y-auto p-6">
      <AssistantAvatar size={56} follow />
      <h2 className="text-center text-xl font-semibold tracking-tight">
        {t('studio-title', { organization: organization.name })}
      </h2>
      <FocusCards disabled={disabled} onPick={onPick} />
    </div>
  );
};

const toMessage = (text: string): ComposerMessage => ({
  text,
  mentions: [],
  page: null,
  files: [],
  selections: [],
});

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

export const SetupChat = ({
  view,
  threadId,
  onReset,
}: {
  view: View;
  threadId: string | null;
  onReset: () => void;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { organization } = useSession();
  const [starting, setStarting] = useState(false);

  const blocked = unavailable(view, threadId, () => {
    setStarting(false);
    onReset();
  });

  if (blocked) return blocked;

  const empty =
    view.transcript.messages.length === 0 && !view.busy && !view.sendError && !view.watch.error;

  const accepted = threadId !== null || view.transcript.messages.length > 0;
  const inFlight = view.busy || (starting && !view.sendError);

  const send = (message: ComposerMessage) => {
    if (!accepted) {
      if (inFlight) return;

      setStarting(true);
    }

    view.send({ ...message, page: WELCOME_PAGE });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {empty ? (
        <Hero
          disabled={view.block !== null || inFlight}
          onPick={(focus) => send(toMessage(focusAbout(t, organization.name, focus)))}
        />
      ) : (
        <Transcript
          messages={view.transcript.messages}
          footer={<TranscriptFooter view={view} />}
          actions={view.actions}
        />
      )}
      <div className="px-3 pb-3">
        <Composer
          open
          roomy={false}
          model={view.model}
          agentName={null}
          busy={view.busy}
          block={view.block}
          blockShown={empty}
          page={null}
          onHidePage={() => undefined}
          onSend={send}
          onStop={view.stop}
          minimal
          placeholder={t('studio-placeholder')}
        />
      </div>
    </div>
  );
};
