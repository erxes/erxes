import { IconArrowRight } from '@tabler/icons-react';
import { Button, Spinner } from 'erxes-ui';
import { useAtom, useSetAtom } from 'jotai';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type Attachments, useAttachments } from '~/modules/assistant/useAttachments';
import { useConversation, useRunEnded } from '~/modules/assistant/useConversation';
import { useSession } from '~/modules/auth/session';
import { ONBOARDING_NS } from '../i18n';
import { setupAnswersState, setupMessage } from '../setup/answers';
import { Readiness, useReadiness, useRefreshReadiness } from '../setup/readiness';
import { SetupProgress } from '../setup/SetupProgress';
import { SetupQuestions } from '../setup/SetupQuestions';
import { onboardingThreadState, useOnboardingScope } from '../state/onboardingState';
import type { useFinishOnboarding } from '../useFinishOnboarding';
import { ExampleDataSwitch } from './ExampleDataSwitch';
import { InviteCard } from './InviteCard';

const WELCOME_PAGE = { path: '/welcome' };

type Finish = ReturnType<typeof useFinishOnboarding>;

type ExampleData = [boolean, (value: boolean) => void];

export const StudioStep = ({ finish }: { finish: Finish }) => {
  const setThreadId = useSetAtom(onboardingThreadState(useOnboardingScope()));
  const [run, setRun] = useState(0);
  const exampleData = useState(false);
  const attachments = useAttachments();

  return (
    <Studio
      key={run}
      finish={finish}
      exampleData={exampleData}
      attachments={attachments}
      onReset={() => {
        setThreadId(null);
        setRun((current) => current + 1);
      }}
    />
  );
};

const Studio = ({
  finish,
  exampleData: [exampleData, setExampleData],
  attachments,
  onReset,
}: {
  finish: Finish;
  exampleData: ExampleData;
  attachments: Attachments;
  onReset: () => void;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { organization } = useSession();
  const scope = useOnboardingScope();
  const [threadId, setThreadId] = useAtom(onboardingThreadState(scope));
  const [answers, setAnswers] = useAtom(setupAnswersState(scope));
  const view = useConversation({ key: 'onboarding', threadId }, setThreadId, true, null);
  const running = view.busy || (threadId !== null && view.watch.isPending);
  const readiness = useReadiness(running, answers);
  const refresh = useRefreshReadiness();
  const entering = finish.isPending && finish.variables.via === 'enter';
  const started = threadId !== null || view.busy || view.sendError !== null;

  useRunEnded(running, () => void refresh());

  if (!started) {
    return (
      <SetupQuestions
        answers={answers}
        onAnswers={(patch) => setAnswers({ ...answers, ...patch })}
        attachments={attachments}
        busy={finish.isPending}
        onSkip={() => finish.mutate({ exampleData: false, via: 'skip' })}
        onSubmit={() => {
          if (answers.source === 'fresh') setExampleData(true);

          view.send({
            text: setupMessage(t, organization.name, answers, attachments.files.length),
            mentions: [],
            page: WELCOME_PAGE,
            files: attachments.files,
            selections: [],
          });
        }}
      />
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 gap-4 lg:grid-cols-3">
      <section className="flex min-h-128 flex-col overflow-hidden rounded-2xl border bg-background shadow-sm lg:col-span-2 lg:h-160">
        <SetupProgress view={view} threadId={threadId} onReset={onReset} />
      </section>
      <aside className="flex flex-col gap-3">
        <Readiness readiness={readiness} />
        <InviteCard />
        <ExampleDataSwitch
          label={t('example-data-ai')}
          checked={exampleData}
          onChange={setExampleData}
        />
        <Button
          size="lg"
          variant={readiness.ready ? 'default' : 'outline'}
          disabled={finish.isPending}
          onClick={() => finish.mutate({ exampleData, via: 'enter' })}
        >
          {entering ? <Spinner size="sm" /> : <IconArrowRight />}
          {t('enter-workspace')}
        </Button>
      </aside>
    </div>
  );
};
