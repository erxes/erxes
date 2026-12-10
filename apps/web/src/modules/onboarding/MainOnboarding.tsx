import { useIsMutating } from '@tanstack/react-query';
import { usePreviousHotkeyScope } from 'erxes-ui';
import { useAtom } from 'jotai';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { orpc } from '@erxes/core-contract/client';
import { QueryState } from '~/components/QueryState';
import { LANDING } from '~/lib/landing';
import { paths } from '~/lib/paths';
import { useSession } from '~/modules/auth/session';
import { usePluginTranslations } from '~/modules/plugins/pluginText';
import { usePlugins } from '~/modules/plugins/usePlugins';
import { usePlan } from '~/modules/saas/usePlan';
import { EssentialsStep } from './components/EssentialsStep';
import { TeamStep, UpdatesStep } from './components/LastStep';
import { LookupFailed } from './components/LookupFailed';
import { OnboardingShell } from './components/OnboardingShell';
import { PasswordSection } from './components/PasswordSection';
import { StartStep } from './components/StartStep';
import { WhoStep } from './components/WhoStep';
import { useOnboardingFlow } from './flow';
import { useNeedsOnboarding } from './OnboardingGuard';
import { startingName } from './profile';
import {
  type OnboardingStep,
  onboardingStepState,
  useOnboardingScope,
} from './state/onboardingState';
import { useFinishOnboarding } from './useFinishOnboarding';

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

const Step = ({
  step,
  finish,
  move,
}: {
  step: OnboardingStep;
  finish: ReturnType<typeof useFinishOnboarding>;
  move: (offset: 1 | -1) => void;
}) => {
  const { user } = useSession();
  const { owner } = useOnboardingFlow();
  const [name, setName] = useState(() => startingName(user));
  const [start, setStart] = useState<string | null>(null);
  const next = () => move(1);
  const back = () => move(-1);

  if (step === 'profile') return <EssentialsStep name={name} onName={setName} onContinue={next} />;

  if (step === 'who') return <WhoStep onNext={next} onBack={back} />;

  if (step === 'start') {
    return <StartStep tapped={start} onTap={setStart} onNext={next} onBack={back} />;
  }

  return owner ? (
    <TeamStep finish={finish} onBack={back} />
  ) : (
    <UpdatesStep finish={finish} onBack={back} />
  );
};

const GuidedOnboarding = () => {
  usePlugins();
  usePluginTranslations();

  const { steps } = useOnboardingFlow();
  const plan = usePlan();
  const [stored, setStep] = useAtom(onboardingStepState(useOnboardingScope()));
  const step = steps.includes(stored) ? stored : 'profile';
  const index = steps.indexOf(step);
  const finish = useFinishOnboarding();
  const savingProfile = useIsMutating({ mutationKey: orpc.users.update.mutationKey() }) > 0;

  const move = (offset: 1 | -1) => {
    if (finish.isPending || finish.isSuccess) return;

    setStep(steps[index + offset] ?? step);
  };

  return (
    <OnboardingShell step={index + 1} steps={steps.length} finish={finish} busy={savingProfile}>
      <LookupFailed queries={[plan]} />
      <Step step={step} finish={finish} move={move} />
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
