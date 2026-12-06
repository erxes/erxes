import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { orpc } from '@erxes/core-contract/client';
import { paths } from '~/lib/paths';
import { onboardingStepState, onboardingThreadState } from './state/onboardingState';

const EXAMPLES_WAIT_MS = 6000;

const EXAMPLES_POLL_MS = 1000;

const examplesArrived = () =>
  orpc.customers.list.call({ limit: 1 }).then(
    (page) => page.data.length > 0,
    (error: unknown) => {
      console.warn('[onboarding] checking for example data', error);

      return false;
    },
  );

const waitForExamples = async () => {
  const until = Date.now() + EXAMPLES_WAIT_MS;

  while (Date.now() < until && !(await examplesArrived())) {
    await new Promise((resolve) => setTimeout(resolve, EXAMPLES_POLL_MS));
  }
};

export const useFinishOnboarding = () => {
  const { i18n } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const setStep = useSetAtom(onboardingStepState);
  const setThread = useSetAtom(onboardingThreadState);

  return useMutation({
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
