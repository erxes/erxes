import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSetAtom } from 'jotai';
import { RESET } from 'jotai/utils';
import { useNavigate } from 'react-router-dom';
import { orpc } from '@erxes/core-contract/client';
import { LANDING } from '~/lib/landing';
import { paths } from '~/lib/paths';
import { welcomeChatAction } from '~/modules/assistant/assistantState';
import { hasAiProvider } from '~/modules/assistant/providers';
import { useCan } from '~/modules/auth/session';
import {
  onboardingStepState,
  onboardingWhoState,
  useOnboardingScope,
} from './state/onboardingState';

const FINISH_ONBOARDING_KEY = ['onboarding', 'finish'];

type Finish = { via: 'skip' | 'enter' | 'ai' };

export const useFinishOnboarding = () => {
  const client = useQueryClient();
  const navigate = useNavigate();
  const scope = useOnboardingScope();
  const setStep = useSetAtom(onboardingStepState(scope));
  const setWho = useSetAtom(onboardingWhoState(scope));
  const welcome = useSetAtom(welcomeChatAction);
  const canChat = useCan()('assistant.chat');

  const greet = async () => {
    const listed = await client
      .query(orpc.assistant.providers.queryOptions())
      .catch(() => undefined);

    if (hasAiProvider(listed)) welcome();
  };

  return useMutation({
    mutationKey: FINISH_ONBOARDING_KEY,
    mutationFn: (_: Finish) => orpc.auth.onboarded.call(),
    onSuccess: (session, { via }) => {
      setStep(RESET);
      setWho(RESET);
      client.setQueryData(orpc.auth.me.queryKey(), session);
      void client.invalidateQueries();
      void navigate(paths.home, { replace: true, state: LANDING });

      if (via !== 'ai' && canChat) void greet();
    },
  });
};
