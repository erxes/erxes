import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { RESET } from 'jotai/utils';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { LANDING } from '~/lib/landing';
import { paths } from '~/lib/paths';
import { welcomeChatAction } from '~/modules/assistant/assistantState';
import { hasAiProvider } from '~/modules/assistant/providers';
import { useCan } from '~/modules/auth/session';
import { ONBOARDING_NS } from './i18n';
import {
  onboardingStartState,
  onboardingStepState,
  onboardingWhoState,
  useOnboardingScope,
} from './state/onboardingState';

const FINISH_ONBOARDING_KEY = ['onboarding', 'finish'];

type Finish = { via: 'skip' | 'enter' | 'ai' };

export const useFinishOnboarding = () => {
  const { t } = useTranslation(ONBOARDING_NS);
  const client = useQueryClient();
  const navigate = useNavigate();
  const scope = useOnboardingScope();
  const setStep = useSetAtom(onboardingStepState(scope));
  const setWho = useSetAtom(onboardingWhoState(scope));
  const setStart = useSetAtom(onboardingStartState(scope));
  const welcome = useSetAtom(welcomeChatAction);
  const canChat = useCan()('assistant.chat');

  const greet = async () => {
    try {
      if (hasAiProvider(await orpc.assistant.providers.call())) welcome();
    } catch (error) {
      toast({
        title: t('greet-failed'),
        description: messageOf(error),
        variant: 'destructive',
      });
    }
  };

  return useMutation({
    mutationKey: FINISH_ONBOARDING_KEY,
    mutationFn: (_: Finish) => orpc.auth.onboarded.call(),
    onSuccess: (session, { via }) => {
      setStep(RESET);
      setWho(RESET);
      setStart(RESET);
      client.setQueryData(orpc.auth.me.queryKey(), session);
      void client.invalidateQueries();
      void navigate(paths.home, { replace: true, state: LANDING });

      if (via !== 'ai' && canChat) void greet();
    },
  });
};
