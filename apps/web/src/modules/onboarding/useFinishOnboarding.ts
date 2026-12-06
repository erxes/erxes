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

const customerCount = (timeout: number) =>
  orpc.customers.list
    .call({ limit: 1 }, { signal: AbortSignal.timeout(timeout) })
    .then((page) => page.totalCount ?? page.data.length)
    .catch(() => null);

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const examplesArrived = async (before: number, timeout: number) => {
  const now = await customerCount(timeout);

  return now !== null && now > before;
};

const waitForExamples = async (before: number) => {
  const until = Date.now() + EXAMPLES_WAIT_MS;
  let left = EXAMPLES_WAIT_MS;

  while (left > 0 && !(await examplesArrived(before, left))) {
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
      const before = exampleData ? ((await customerCount(EXAMPLES_POLL_MS)) ?? 0) : 0;

      const session = await orpc.auth.onboarded.call({
        exampleData,
        language: i18n.language.startsWith('mn') ? 'mn' : 'en',
      });

      if (exampleData) await waitForExamples(before);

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
