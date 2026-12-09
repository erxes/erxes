import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSetAtom } from 'jotai';
import { useNavigate } from 'react-router-dom';
import { orpc } from '@erxes/core-contract/client';
import { LANDING } from '~/lib/landing';
import { paths } from '~/lib/paths';
import {
  onboardingStepState,
  onboardingThreadState,
  useOnboardingScope,
} from './state/onboardingState';

export const FINISH_ONBOARDING_KEY = ['onboarding', 'finish'];

/** `via` tells which button finished, so only that one spins. */
type Finish = { via: 'skip' | 'enter' };

export const useFinishOnboarding = () => {
  const client = useQueryClient();
  const navigate = useNavigate();
  const scope = useOnboardingScope();
  const setStep = useSetAtom(onboardingStepState(scope));
  const setThread = useSetAtom(onboardingThreadState(scope));

  return useMutation({
    mutationKey: FINISH_ONBOARDING_KEY,
    mutationFn: (_: Finish) => orpc.auth.onboarded.call(),
    onSuccess: (session) => {
      setStep(1);
      setThread(null);
      client.setQueryData(orpc.auth.me.queryKey(), session);
      void client.invalidateQueries();
      void navigate(paths.home, { replace: true, state: LANDING });
    },
  });
};
