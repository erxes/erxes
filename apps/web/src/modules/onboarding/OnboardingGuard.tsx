import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { useSession } from '~/modules/auth/session';

export const useNeedsOnboarding = () => {
  const { user } = useSession();

  return !user.onboardedAt;
};

export const OnboardingGuard = ({ children }: { children: ReactNode }) => {
  const needsOnboarding = useNeedsOnboarding();

  if (needsOnboarding) {
    return <Navigate to={paths.welcome} replace />;
  }

  return <>{children}</>;
};
