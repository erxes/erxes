import { IconArrowRight } from '@tabler/icons-react';
import { Button, Spinner } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { messageOf } from '@erxes/core-contract/client';
import { Logo } from '~/modules/auth/components/Logo';
import { ONBOARDING_NS } from '../i18n';
import type { useFinishOnboarding } from '../useFinishOnboarding';

type Finish = ReturnType<typeof useFinishOnboarding>;

const StepIndicator = ({ step }: { step: 1 | 2 }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const labels = [t('step-essentials'), t('step-ai')];

  return (
    <ol className="flex items-center gap-3 text-xs font-medium">
      {labels.map((label, index) => (
        <li
          key={label}
          aria-current={index + 1 === step ? 'step' : undefined}
          className="flex items-center gap-1.5 text-muted-foreground aria-[current=step]:text-foreground"
        >
          <span className="flex size-5 items-center justify-center rounded-full border text-2xs">
            {index + 1}
          </span>
          {label}
        </li>
      ))}
    </ol>
  );
};

export const OnboardingShell = ({
  step,
  showSteps,
  finish,
  busy,
  children,
}: {
  step: 1 | 2;
  showSteps: boolean;
  finish: Finish;
  busy: boolean;
  children: ReactNode;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const skipping = finish.isPending && finish.variables.via === 'skip';

  return (
    <div className="flex min-h-screen w-full flex-col bg-background">
      <header className="grid grid-cols-3 items-center gap-2 border-b px-4 py-3 sm:px-6">
        <Logo className="h-6 text-foreground" />
        <div className="flex justify-center">{showSteps && <StepIndicator step={step} />}</div>
        <div className="flex justify-end">
          {step === 1 && (
            <Button
              variant="ghost"
              size="sm"
              tone="muted"
              disabled={finish.isPending || busy}
              onClick={() => finish.mutate({ exampleData: false, via: 'skip' })}
            >
              {skipping ? <Spinner size="sm" /> : <IconArrowRight />}
              {t('skip')}
            </Button>
          )}
        </div>
      </header>
      {finish.error && (
        <p role="alert" className="px-6 pt-3 text-center text-sm text-destructive-text">
          {messageOf(finish.error)}
        </p>
      )}
      <main className="flex min-h-0 flex-1 flex-col px-4 py-6 sm:px-6 sm:py-10">{children}</main>
    </div>
  );
};
