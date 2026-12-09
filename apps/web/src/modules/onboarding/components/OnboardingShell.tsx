import { IconArrowRight } from '@tabler/icons-react';
import { Button, Spinner } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { messageOf } from '@erxes/core-contract/client';
import { Logo } from '~/modules/auth/components/Logo';
import { ONBOARDING_NS } from '../i18n';
import type { useFinishOnboarding } from '../useFinishOnboarding';

type Finish = ReturnType<typeof useFinishOnboarding>;

const StepDots = ({ step, steps }: { step: number; steps: number }) => {
  const { t } = useTranslation(ONBOARDING_NS);

  return (
    <ol aria-label={t('steps', { step, count: steps })} className="flex items-center gap-2">
      {Array.from({ length: steps }, (_, index) => index + 1).map((dot) => (
        <li
          key={dot}
          aria-current={dot === step ? 'step' : undefined}
          className="size-2 rounded-full bg-muted-foreground/30 transition-all aria-[current=step]:w-5 aria-[current=step]:bg-primary"
        />
      ))}
    </ol>
  );
};

export const OnboardingShell = ({
  step,
  steps,
  finish,
  busy,
  children,
}: {
  step: number;
  steps: number;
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
        <div className="flex justify-center">
          <StepDots step={step} steps={steps} />
        </div>
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            tone="muted"
            disabled={finish.isPending || busy}
            onClick={() => finish.mutate({ via: 'skip' })}
          >
            {skipping ? <Spinner size="sm" /> : <IconArrowRight />}
            {t('skip')}
          </Button>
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
