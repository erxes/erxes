import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { RESET } from 'jotai/utils';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { LANDING } from '~/lib/landing';
import { paths } from '~/lib/paths';
import { detectedTimeZone } from '~/lib/timeZones';
import { type WelcomeLead, welcomeChatAction } from '~/modules/assistant/assistantState';
import { hasAiProvider } from '~/modules/assistant/providers';
import { useCan } from '~/modules/auth/session';
import { ONBOARDING_NS } from './i18n';
import { isConcrete, useGoalChoice } from './setup/goalChoices';
import {
  onboardingGoalState,
  onboardingLandingState,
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
  const setGoal = useSetAtom(onboardingGoalState(scope));
  const setLanding = useSetAtom(onboardingLandingState);
  const { saved: goal } = useGoalChoice();
  const welcome = useSetAtom(welcomeChatAction);
  const canChat = useCan()('assistant.chat');

  const greet = async (lead: WelcomeLead | null) => {
    try {
      if (hasAiProvider(await orpc.assistant.providers.call())) welcome(lead);
    } catch (error) {
      toast({
        title: t('greet-failed'),
        description: messageOf(error),
        variant: 'destructive',
      });
    }
  };

  const lead = isConcrete(goal)
    ? { label: goal.label, ask: t('goal-ask', { goal: goal.label }) }
    : null;

  return useMutation({
    mutationKey: FINISH_ONBOARDING_KEY,
    mutationFn: (_: Finish) => {
      const timezone = detectedTimeZone();

      return orpc.auth.onboarded.call(timezone ? { timezone } : undefined);
    },
    onSuccess: (session, { via }) => {
      const landing = goal?.path ?? paths.home;

      setStep(RESET);
      setWho(RESET);
      setGoal(RESET);
      setLanding(landing);
      client.setQueryData(orpc.auth.me.queryKey(), session);
      void client.invalidateQueries();
      void navigate(landing, { replace: true, state: LANDING });

      if (via !== 'ai' && canChat) void greet(lead);
    },
  });
};
