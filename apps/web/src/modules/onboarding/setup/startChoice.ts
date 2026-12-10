import { useAtom, useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';
import { useMemberAppearance } from '~/modules/appearance/useAppearance';
import { useOnboardingFlow } from '../flow';
import { ONBOARDING_NS } from '../i18n';
import {
  onboardingStartState,
  onboardingWhoState,
  useOnboardingScope,
} from '../state/onboardingState';
import { HOME, useStartOptions } from './basicsChoices';
import { usePluginCards } from './pluginChoices';

const useWhoApp = () => {
  const { who } = useOnboardingFlow();
  const { keys } = useAtomValue(onboardingWhoState(useOnboardingScope()));

  return usePluginCards(who.slot).find(({ key }) => keys.includes(key))?.path;
};

export const useStartChoice = () => {
  const { t } = useTranslation(ONBOARDING_NS);
  const options = useStartOptions(t('start-home'));
  const { startPage } = useMemberAppearance();
  const whoApp = useWhoApp();
  const [chosen, choose] = useAtom(onboardingStartState(useOnboardingScope()));

  const picked =
    [chosen, startPage, whoApp].find((path) => options.some((option) => option.key === path)) ??
    HOME;

  return { options, picked, choose };
};
