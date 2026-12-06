import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { orpc } from '@erxes/core-contract/client';
import { paths } from '~/lib/paths';
import {
  onboardingStepState,
  onboardingThreadState,
  useOnboardingScope,
} from './state/onboardingState';

const EXAMPLES_WAIT_MS = 6000;

const EXAMPLES_POLL_MS = 1000;

const EXAMPLE_EMAILS = { limit: 1, search: '@example.com' } as const;

const examplesArrived = (timeout: number) =>
  orpc.customers.list
    .call(EXAMPLE_EMAILS, { signal: AbortSignal.timeout(timeout) })
    .then((page) => page.data.length > 0)
    .catch(() => false);

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const waitForExamples = async () => {
  const until = Date.now() + EXAMPLES_WAIT_MS;
  let left = EXAMPLES_WAIT_MS;

  while (left > 0 && !(await examplesArrived(left))) {
    await pause(Math.min(EXAMPLES_POLL_MS, Math.max(until - Date.now(), 0)));
    left = until - Date.now();
  }
};

export const FINISH_ONBOARDING_KEY = ['onboarding', 'finish'];

export const useFinishOnboarding = () => {
  const { i18n } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const scope = useOnboardingScope();
  const setStep = useSetAtom(onboardingStepState(scope));
  const setThread = useSetAtom(onboardingThreadState(scope));

  return useMutation({
    mutationKey: FINISH_ONBOARDING_KEY,
    mutationFn: async ({ exampleData }: { exampleData: boolean; via: 'skip' | 'enter' }) => {
      const session = await orpc.auth.onboarded.call({
        exampleData,
        language: i18n.language.startsWith('mn') ? 'mn' : 'en',
      });

      if (exampleData) await waitForExamples();

      return session;
    },
    onSuccess: (session) => {
      setStep(1);
      setThread(null);
      client.setQueryData(orpc.auth.me.queryKey(), session);
      void client.invalidateQueries();
      void navigate(paths.home, { replace: true });
    },
  });
};
