import { paths } from '~/lib/paths';
import { usePreviousHotkeyScope } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useSession } from '~/modules/auth/session';
import { Appear } from './components/Appear';
import { FinalSection } from './components/FinalSection';
import { InviteTeamMemberSection } from './components/InviteTeamMemberSection';
import { MemberWelcome } from './components/MemberWelcome';
import { OnboardingLeftSideBar } from './components/OnboardingLeftSideBar';
import { OnboardingStepper } from './components/OnboardingStepper';
import { getOnboardingSteps, type OnboardingStepDef } from './components/onboardingSteps';
import { PasswordSection } from './components/PasswordSection';
import { ProfileSection } from './components/ProfileSection';
import { SetupScreen } from './components/SetupScreen';
import { ThemeSection } from './components/ThemeSection';
import { WelcomeSection } from './components/WelcomeSection';
import { useNeedsOnboarding } from './OnboardingGuard';
import { onboardingStepState } from './state/onboardingState';

/** Keyboard shortcuts of the steps live in the `welcome` scope while onboarding is open. */
const useWelcomeHotkeyScope = () => {
  const { setHotkeyScopeAndMemorizePreviousScope, goBackToPreviousHotkeyScope } =
    usePreviousHotkeyScope();

  useEffect(() => {
    setHotkeyScopeAndMemorizePreviousScope('welcome');

    return () => goBackToPreviousHotkeyScope();
  }, [setHotkeyScopeAndMemorizePreviousScope, goBackToPreviousHotkeyScope]);
};

/** The section of the current step. */
const StepContent = ({
  step,
  steps,
  exampleData,
  onStep,
  onFinish,
}: {
  step: number;
  steps: OnboardingStepDef[];
  exampleData?: { value: boolean; onChange: (value: boolean) => void };
  onStep: (step: number) => void;
  onFinish: () => void;
}) => {
  const next = () => onStep(step + 1);

  switch (steps[step - 1]?.key) {
    case 'welcome':
      return <WelcomeSection steps={steps} onContinue={next} />;
    case 'password':
      // Once it is set the step leaves the list, so the profile takes its number.
      return <PasswordSection onContinue={() => onStep(step)} />;
    case 'profile':
      return <ProfileSection onContinue={next} />;
    case 'theme':
      return <ThemeSection onContinue={next} />;
    case 'invite':
      return <InviteTeamMemberSection onContinue={next} />;
    case 'done':
      return <FinalSection exampleData={exampleData} onContinue={onFinish} />;
    default:
      return null;
  }
};

/**
 * A member joining an organisation someone else set up: the password when
 * they have none, then one welcome screen.
 */
const MemberOnboarding = ({ onDone }: { onDone: () => void }) => {
  const { hasPassword } = useSession();

  return (
    <div className="flex h-screen w-full items-center justify-center px-6">
      {hasPassword ? (
        <MemberWelcome onDone={onDone} />
      ) : (
        <div className="w-full max-w-md">
          <PasswordSection onContinue={() => undefined} />
        </div>
      )}
    </div>
  );
};

export const MainOnboarding = () => {
  const navigate = useNavigate();
  const needsOnboarding = useNeedsOnboarding();
  const { user } = useSession();

  useWelcomeHotkeyScope();

  if (!needsOnboarding) return <Navigate to={paths.home} replace />;

  const goHome = () => void navigate(paths.home, { replace: true });

  // The owner opens a fresh organisation and walks through its setup.
  return user.role === 'owner' ? (
    <OwnerOnboarding onDone={goHome} />
  ) : (
    <MemberOnboarding onDone={goHome} />
  );
};

const OwnerOnboarding = ({ onDone }: { onDone: () => void }) => {
  const { hasPassword } = useSession();
  const [exampleData, setExampleData] = useState(true);
  // After the last step: "Setting up …" while it is saved (on the member, so
  // other browsers skip the steps too) and the example data is seeded.
  const [settingUp, setSettingUp] = useState(false);
  const [storedStep, setCurrentStep] = useAtom(onboardingStepState);

  const steps = useMemo(() => getOnboardingSteps({ needsPassword: !hasPassword }), [hasPassword]);

  // A step kept from another layout (e.g. before the password was set) starts over.
  const currentStep = storedStep >= 1 && storedStep <= steps.length ? storedStep : 1;

  if (settingUp) {
    return (
      <SetupScreen
        exampleData={exampleData}
        onDone={() => {
          setCurrentStep(1);
          onDone();
        }}
      />
    );
  }

  return (
    <div className="flex h-screen w-full flex-col lg:flex-row">
      <OnboardingLeftSideBar
        steps={steps}
        currentStep={currentStep}
        onSelectStep={setCurrentStep}
      />

      <div className="relative flex w-full flex-1 flex-col items-center justify-center gap-4 px-6 py-10 lg:w-1/2 lg:py-0">
        <div className="absolute left-6 right-6 top-6 flex items-center gap-3 lg:left-10 lg:right-10 lg:top-8">
          <Appear
            key={currentStep}
            y={-6}
            duration={300}
            className="text-xs font-semibold uppercase tracking-wider text-primary-text"
          >
            Step {currentStep} of {steps.length}
          </Appear>
          <span className="h-px flex-1 bg-linear-to-r from-primary/60 to-transparent" />
        </div>
        <div className="flex w-5/6 flex-col items-center justify-center gap-4 lg:w-4/6">
          <StepContent
            step={currentStep}
            steps={steps}
            exampleData={{ value: exampleData, onChange: setExampleData }}
            onStep={setCurrentStep}
            onFinish={() => setSettingUp(true)}
          />
        </div>
      </div>

      {currentStep > 1 && (
        <div className="flex items-center justify-center gap-2 absolute bottom-6 lg:hidden">
          <OnboardingStepper
            stepCount={steps.length}
            currentStep={currentStep}
            setCurrentStep={(index) => {
              const target = steps[index - 1];

              if (target && index <= currentStep) setCurrentStep(target.step);
            }}
          />
        </div>
      )}
    </div>
  );
};
