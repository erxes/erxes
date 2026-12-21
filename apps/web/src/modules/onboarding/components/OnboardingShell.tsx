import { IconArrowRight } from '@tabler/icons-react';
import { Button, cn, Spinner } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { messageOf } from '@erxes/core-contract/client';
import { useOnboardingFlow } from '../flow';
import { ONBOARDING_NS } from '../i18n';
import type { OnboardingStep } from '../state/onboardingState';
import type { useFinishOnboarding } from '../useFinishOnboarding';
import { SplitFrame } from './SplitFrame';
import { WorkspacePreview } from './WorkspacePreview';

type Finish = ReturnType<typeof useFinishOnboarding>;

type WelcomeStep = OnboardingStep | 'password';

const Stepper = ({ step, hasPasswordStep }: { step: WelcomeStep; hasPasswordStep: boolean }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { steps: questions, labels } = useOnboardingFlow();

  const steps: readonly WelcomeStep[] = hasPasswordStep
    ? ['language', 'password', ...questions.slice(1)]
    : questions;

  const current = steps.indexOf(step);

  return (
    <ol
      aria-label={t('steps', { step: current + 1, count: steps.length })}
      className={cn(
        'col-span-2 row-start-2 mx-auto flex w-full @3xl:col-span-1 @3xl:col-start-2 @3xl:row-start-1',
        hasPasswordStep ? 'max-w-md @3xl:w-96' : 'max-w-96 @3xl:w-welcome-steps',
      )}
    >
      {steps.map((key, index) => (
        <li
          key={key}
          aria-current={index === current ? 'step' : undefined}
          data-done={index < current || undefined}
          data-current={index === current || undefined}
          className="group/step relative flex min-w-0 flex-1 flex-col items-center gap-2 before:absolute before:top-2.25 before:right-1/2 before:-left-1/2 before:mx-5 before:h-0.5 before:rounded-full before:bg-muted-foreground/25 first:before:hidden data-current:before:bg-primary-text data-done:before:bg-primary-text"
        >
          <span className="flex size-5 items-center justify-center rounded-full border-2 border-muted-foreground/25 bg-background group-data-current/step:border-primary-text group-data-current/step:ring-4 group-data-current/step:ring-primary/15 group-data-done/step:border-primary-text group-data-done/step:bg-primary-text">
            <span className="size-1.5 rounded-full bg-muted-foreground/25 group-data-current/step:bg-primary-text group-data-done/step:bg-background" />
          </span>
          <span
            className={cn(
              'text-xs whitespace-nowrap text-muted-foreground group-data-current/step:font-semibold group-data-current/step:text-foreground group-data-done/step:text-foreground',
              hasPasswordStep && index !== current && '@max-sm:sr-only',
            )}
          >
            {t(key === 'password' ? key : labels[key])}
          </span>
        </li>
      ))}
    </ol>
  );
};

export const OnboardingShell = ({
  step,
  hasPasswordStep,
  canSkip,
  name,
  goal,
  finish,
  busy,
  children,
}: {
  step: WelcomeStep;
  hasPasswordStep: boolean;
  canSkip: boolean;
  name: string;
  goal: string | null;
  finish: Finish;
  busy: boolean;
  children: ReactNode;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const skipping = finish.isPending && finish.variables.via === 'skip';

  return (
    <SplitFrame
      aside={<WorkspacePreview name={name} goal={goal} onTeam={step === 'last'} />}
      header={
        <>
          <Stepper step={step} hasPasswordStep={hasPasswordStep} />
          {canSkip && (
            <Button
              variant="ghost"
              size="sm"
              tone="muted"
              className="col-start-2 row-start-1 justify-self-end @3xl:col-start-3"
              disabled={finish.isPending || busy}
              onClick={() => finish.mutate({ via: 'skip' })}
            >
              {t('skip')}
              {skipping ? <Spinner size="sm" /> : <IconArrowRight />}
            </Button>
          )}
        </>
      }
    >
      {finish.error && (
        <p role="alert" className="px-6 pt-3 text-center text-sm text-destructive-text">
          {messageOf(finish.error)}
        </p>
      )}
      <main className="flex min-h-0 flex-1 flex-col px-4 py-6 sm:px-6 sm:py-10">{children}</main>
    </SplitFrame>
  );
};
