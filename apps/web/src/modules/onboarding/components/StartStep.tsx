import { Spinner } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';
import { OptionCards } from '~/components/OptionCards';
import { useAppearance } from '~/modules/appearance/useAppearance';
import { usePlugins } from '~/modules/plugins/usePlugins';
import { useOnboardingFlow } from '../flow';
import { ONBOARDING_NS } from '../i18n';
import { HOME, useStartOptions } from '../setup/basicsChoices';
import { usePluginCards } from '../setup/pluginChoices';
import { onboardingWhoState, useOnboardingScope } from '../state/onboardingState';
import { Question } from './Question';
import { SaveButton } from './SaveButton';

export const useStartLabel = () => {
  const { t } = useTranslation(ONBOARDING_NS);
  const options = useStartOptions(t('start-home'));
  const { appearance } = useAppearance();

  return (options.find((option) => option.key === appearance.startPage) ?? options[0])?.label;
};

const useWhoApp = () => {
  const { who } = useOnboardingFlow();
  const { keys } = useAtomValue(onboardingWhoState(useOnboardingScope()));

  return usePluginCards(who.slot).find(({ key }) => keys.includes(key))?.path;
};

export const StartStep = ({
  tapped,
  onTap,
  onNext,
  onBack,
}: {
  tapped: string | null;
  onTap: (key: string) => void;
  onNext: () => void;
  onBack: () => void;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const options = useStartOptions(t('start-home'));
  const { appearance, saving, setAppearance } = useAppearance();
  const { loading } = usePlugins();
  const whoApp = useWhoApp();

  const offered = [appearance.startPage, whoApp].find((path) =>
    options.some((option) => option.key === path),
  );

  const picked = tapped ?? offered ?? HOME;

  const save = () => {
    if (saving) return;

    setAppearance({ startPage: picked === HOME ? null : picked }, onNext);
  };

  if (loading) return <Spinner />;

  return (
    <Question
      title={t('basics-start')}
      onBack={onBack}
      onSubmit={save}
      actions={<SaveButton saving={saving} />}
    >
      <OptionCards
        look="tile"
        label={t('basics-start')}
        options={options}
        selected={[picked]}
        disabled={saving}
        arrowsPick={false}
        onPick={onTap}
        onConfirm={save}
      />
    </Question>
  );
};
