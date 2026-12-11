import {
  IconBolt,
  IconCompass,
  IconFileImport,
  IconPackage,
  IconSpeakerphone,
  IconTargetArrow,
} from '@tabler/icons-react';
import { useAtom, useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';
import type { OptionCard } from '~/components/OptionCards';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';
import { appOfPath, useNavApps } from '~/modules/navigation/apps';
import { useOnboardingFlow } from '../flow';
import { ONBOARDING_NS } from '../i18n';
import {
  onboardingGoalState,
  onboardingWhoState,
  useOnboardingScope,
} from '../state/onboardingState';
import { MOST_CARDS, pluginCardsFirst, usePluginCards } from './pluginChoices';

type Goal = OptionCard<string> & { path: string; remote?: string };

const EXPLORE = 'explore';

const CORE_GOALS = [
  {
    key: 'import',
    icon: IconFileImport,
    path: paths.contacts.customers,
    needs: ['contacts.view', 'contacts.import'],
  },
  { key: 'leads', icon: IconTargetArrow, path: paths.contacts.leads, needs: ['contacts.view'] },
  { key: 'products', icon: IconPackage, path: paths.products.list, needs: ['products.manage'] },
  {
    key: 'broadcast',
    icon: IconSpeakerphone,
    path: paths.broadcasts.list,
    needs: ['broadcasts.view', 'broadcasts.manage'],
  },
  {
    key: 'automation',
    icon: IconBolt,
    path: paths.automations.list,
    needs: ['automations.view', 'automations.manage'],
  },
] as const;

const usePluginGoals = (): Goal[] =>
  usePluginCards('goals').flatMap(({ path, ...card }) =>
    path === undefined ? [] : [{ ...card, path: paths.app(path) }],
  );

const useWhoGoal = (): Goal | undefined => {
  const { who } = useOnboardingFlow();
  const { keys } = useAtomValue(onboardingWhoState(useOnboardingScope()));
  const card = usePluginCards(who.slot).find(({ key }) => keys.includes(key));
  const path = card?.path === undefined ? undefined : paths.app(card.path);
  const app = appOfPath(useNavApps(), path ?? '');

  return card && path && app
    ? { key: app.id, label: app.label, icon: app.icon, path, remote: card.remote }
    : undefined;
};

const useGoals = () => {
  const { t } = useTranslation(ONBOARDING_NS);
  const can = useCan();
  const declared = usePluginGoals();
  const whoGoal = useWhoGoal();
  const matching = whoGoal && declared.find(({ remote }) => remote === whoGoal.remote);
  const suggested = matching ?? whoGoal;
  const pluginGoals = suggested ? [suggested, ...declared] : declared;

  const coreGoals: Goal[] = CORE_GOALS.filter(({ needs }) => needs.every(can)).map(
    ({ key, icon, path }) => ({
      key,
      icon,
      path,
      label: t(`goal-${key}`),
      hint: t(`goal-${key}-hint`),
    }),
  );

  const explore: Goal = {
    key: EXPLORE,
    icon: IconCompass,
    path: paths.home,
    label: t('goal-explore'),
    hint: t('goal-explore-hint'),
  };

  return {
    options: [...pluginCardsFirst(pluginGoals, coreGoals, MOST_CARDS - 1), explore],
    suggested: suggested?.key,
  };
};

export const useGoalChoice = (tapped: string | null = null) => {
  const { options, suggested } = useGoals();
  const [confirmed, confirm] = useAtom(onboardingGoalState(useOnboardingScope()));
  const goalOf = (key: string | null | undefined) => options.find((goal) => goal.key === key);
  const saved = goalOf(confirmed);

  return { options, saved, picked: goalOf(tapped) ?? saved ?? goalOf(suggested), confirm };
};

export const isConcrete = (goal: Goal | undefined): goal is Goal =>
  goal !== undefined && goal.key !== EXPLORE;
