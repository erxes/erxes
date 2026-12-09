import { IconArrowRight } from '@tabler/icons-react';
import { useIsMutating, useQuery } from '@tanstack/react-query';
import { Button, Spinner, usePreviousHotkeyScope } from 'erxes-ui';
import { useAtom } from 'jotai';
import type { ReactNode } from 'react';
import { Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { orpc } from '@erxes/core-contract/client';
import { CrashBoundary } from '~/components/CrashBoundary';
import { QueryState } from '~/components/QueryState';
import { LANDING } from '~/lib/landing';
import { lazyNamed } from '~/lib/lazyNamed';
import { paths } from '~/lib/paths';
import { hasAiProvider } from '~/modules/assistant/providers';
import { useSession } from '~/modules/auth/session';
import { usePlan } from '~/modules/saas/usePlan';
import { EssentialsStep } from './components/EssentialsStep';
import { OnboardingShell } from './components/OnboardingShell';
import { PasswordSection } from './components/PasswordSection';
import { LookupFailed } from './components/LookupFailed';
import { useCanTalkToAi } from './flow';
import { ONBOARDING_NS } from './i18n';
import { useNeedsOnboarding } from './OnboardingGuard';
import { startingName } from './profile';
import { onboardingStepState, useOnboardingScope } from './state/onboardingState';
import { useFinishOnboarding } from './useFinishOnboarding';

const StudioStep = lazyNamed(() => import('./components/StudioStep'), 'StudioStep');

const useWelcomeHotkeyScope = () => {
  const { setHotkeyScopeAndMemorizePreviousScope, goBackToPreviousHotkeyScope } =
    usePreviousHotkeyScope();

  useEffect(() => {
    setHotkeyScopeAndMemorizePreviousScope('welcome');

    return () => goBackToPreviousHotkeyScope();
  }, [setHotkeyScopeAndMemorizePreviousScope, goBackToPreviousHotkeyScope]);
};

const Centered = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-screen w-full items-center justify-center px-6">{children}</div>
);

const SkipToWorkspace = ({ finish }: { finish: ReturnType<typeof useFinishOnboarding> }) => {
  const { t } = useTranslation(ONBOARDING_NS);

  return (
    <Button
      variant="ghost"
      disabled={finish.isPending}
      onClick={() => finish.mutate({ via: 'skip' })}
    >
      <IconArrowRight />
      {t('skip')}
    </Button>
  );
};

const useHasAi = () => {
  const canChat = useCanTalkToAi();
  const providers = useQuery({ ...orpc.assistant.providers.queryOptions(), enabled: canChat });

  if (!canChat) return { providers: null, hasAi: false };

  return { providers, hasAi: providers.isPending ? undefined : hasAiProvider(providers.data) };
};

const GuidedOnboarding = () => {
  const { user } = useSession();
  const [name, setName] = useState(() => startingName(user));
  const { providers, hasAi } = useHasAi();
  const plan = usePlan();
  const [storedStep, setStep] = useAtom(onboardingStepState(useOnboardingScope()));
  const step = hasAi ? storedStep : 1;
  const finish = useFinishOnboarding();
  const savingProfile = useIsMutating({ mutationKey: orpc.users.update.mutationKey() }) > 0;

  return (
    <OnboardingShell step={step} showSteps={hasAi === true} finish={finish} busy={savingProfile}>
      <LookupFailed queries={providers?.data ? [providers, plan] : [plan]} />
      {providers?.isError && !providers.data ? (
        <QueryState query={providers} className="m-auto">
          {() => null}
        </QueryState>
      ) : step === 1 ? (
        <EssentialsStep
          hasAi={hasAi}
          finish={finish}
          name={name}
          onName={setName}
          onContinue={() => setStep(2)}
        />
      ) : (
        <CrashBoundary scope="page" action={<SkipToWorkspace finish={finish} />}>
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center">
                <Spinner />
              </div>
            }
          >
            <StudioStep finish={finish} />
          </Suspense>
        </CrashBoundary>
      )}
    </OnboardingShell>
  );
};

export const MainOnboarding = () => {
  const needsOnboarding = useNeedsOnboarding();
  const { user, hasPassword } = useSession();
  const plan = usePlan();

  useWelcomeHotkeyScope();

  if (!needsOnboarding) return <Navigate to={paths.home} replace state={LANDING} />;

  if (!hasPassword && !plan.data) {
    return (
      <Centered>
        <QueryState query={plan}>{() => null}</QueryState>
      </Centered>
    );
  }

  if (!hasPassword && plan.data?.saas !== true) {
    return (
      <Centered>
        <div className="w-full max-w-md">
          <LookupFailed queries={[plan]} />
          <PasswordSection onContinue={() => undefined} />
        </div>
      </Centered>
    );
  }

  return <GuidedOnboarding key={user.id} />;
};
