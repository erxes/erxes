import { Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { OptionCards } from '~/components/OptionCards';
import { useAppearance } from '~/modules/appearance/useAppearance';
import { usePlugins } from '~/modules/plugins/usePlugins';
import { ONBOARDING_NS } from '../i18n';
import { HOME, useStartOptions } from '../setup/basicsChoices';
import { useStartChoice } from '../setup/startChoice';
import { Question } from './Question';
import { SaveButton } from './SaveButton';

export const useStartLabel = () => {
  const { t } = useTranslation(ONBOARDING_NS);
  const options = useStartOptions(t('start-home'));
  const { appearance } = useAppearance();

  return (options.find((option) => option.key === appearance.startPage) ?? options[0])?.label;
};

export const StartStep = ({ onNext, onBack }: { onNext: () => void; onBack: () => void }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { options, picked, choose } = useStartChoice();
  const { saving, setAppearance } = useAppearance();
  const { loading } = usePlugins();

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
        onPick={choose}
        onConfirm={save}
      />
    </Question>
  );
};
