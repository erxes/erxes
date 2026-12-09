import { IconArrowRight } from '@tabler/icons-react';
import { Button, Spinner } from 'erxes-ui';
import { useAtom, useSetAtom } from 'jotai';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type Attachments, useAttachments } from '~/modules/assistant/useAttachments';
import { useConversation } from '~/modules/assistant/useConversation';
import { useSession } from '~/modules/auth/session';
import { useOnboardingFlow } from '../flow';
import { ONBOARDING_NS } from '../i18n';
import { SetupRail } from '../setup/SetupRail';
import { SetupStage } from '../setup/SetupStage';
import { onboardingThreadState, useOnboardingScope } from '../state/onboardingState';
import type { useFinishOnboarding } from '../useFinishOnboarding';
import { InviteCard } from './InviteCard';

const WELCOME_PAGE = { path: '/welcome' };

type Finish = ReturnType<typeof useFinishOnboarding>;

const asMessage = (text: string, files: Attachments['files'] = []) => ({
  text,
  mentions: [],
  page: WELCOME_PAGE,
  files,
  selections: [],
});

export const StudioStep = ({ finish }: { finish: Finish }) => {
  const setThreadId = useSetAtom(onboardingThreadState(useOnboardingScope()));
  const [run, setRun] = useState(0);
  const attachments = useAttachments();

  return (
    <Studio
      key={run}
      finish={finish}
      attachments={attachments}
      onReset={() => {
        setThreadId(null);
        setRun((current) => current + 1);
      }}
    />
  );
};

const Done = ({ finish, onResume }: { finish: Finish; onResume: () => void }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { owner } = useOnboardingFlow();
  const entering = finish.isPending && finish.variables.via === 'enter';

  return (
    <div className="mt-10 flex flex-col gap-3">
      {owner && <InviteCard />}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Button
          size="lg"
          disabled={finish.isPending}
          onClick={() => finish.mutate({ via: 'enter' })}
        >
          {entering ? <Spinner size="sm" /> : <IconArrowRight />}
          {t('enter-workspace')}
        </Button>
        {owner && (
          <Button size="lg" variant="ghost" onClick={onResume}>
            {t('keep-going')}
          </Button>
        )}
      </div>
    </div>
  );
};

const Studio = ({
  finish,
  attachments,
  onReset,
}: {
  finish: Finish;
  attachments: Attachments;
  onReset: () => void;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { organization } = useSession();
  const flow = useOnboardingFlow();
  const scope = useOnboardingScope();
  const [threadId, setThreadId] = useAtom(onboardingThreadState(scope));

  const view = useConversation(
    { key: 'onboarding', threadId },
    setThreadId,
    true,
    WELCOME_PAGE,
    flow.purpose,
  );

  const running = view.busy || (threadId !== null && view.watch.isPending);
  const autoStarted = useRef(false);
  const idle = threadId === null && !view.busy && view.sendError === null;
  const [plan, setPlan] = useState<HTMLElement | null>(null);

  const start = useEffectEvent(() =>
    view.send(asMessage(t(flow.start, { organization: organization.name }))),
  );

  useEffect(() => {
    if (!idle || autoStarted.current) return;

    autoStarted.current = true;
    start();
  }, [idle]);

  const resume = () => {
    if (!running) view.send(asMessage(t('ask-continue')));
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col overflow-hidden rounded-2xl border bg-background shadow-sm lg:min-h-160 lg:flex-row">
      <SetupRail onSlot={setPlan} />
      <main className="flex min-w-0 flex-1 flex-col px-6 py-10 sm:px-10 lg:px-14 lg:py-14">
        <div className="flex w-full max-w-2xl flex-1 flex-col">
          <SetupStage
            view={view}
            threadId={threadId}
            running={running}
            attachments={attachments}
            plan={plan}
            onResume={resume}
            onReset={onReset}
            done={<Done finish={finish} onResume={resume} />}
          />
        </div>
      </main>
    </div>
  );
};
