import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OptionCards } from '~/components/OptionCards';
import { useAppearance } from '~/modules/appearance/useAppearance';
import { ONBOARDING_NS } from '../i18n';
import { HOME, useStartOptions } from '../setup/basicsChoices';
import { Question } from './Question';
import { SaveButton } from './WhoStep';

export const useStartLabel = () => {
  const { t } = useTranslation(ONBOARDING_NS);
  const options = useStartOptions(t('start-home'));
  const { appearance } = useAppearance();

  return (options.find((option) => option.key === appearance.startPage) ?? options[0])?.label;
};

export const StartStep = ({ onNext, onBack }: { onNext: () => void; onBack: () => void }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const options = useStartOptions(t('start-home'));
  const { appearance, saving, setAppearance } = useAppearance();

  const [tapped, setTapped] = useState<string | null>(null);
  const saved = options.some((option) => option.key === appearance.startPage);
  const picked = tapped ?? (saved ? (appearance.startPage ?? HOME) : HOME);

  const save = (key: string) => {
    if (saving) return;

    setTapped(key);
    setAppearance({ startPage: key === HOME ? null : key }, onNext);
  };

  return (
    <Question
      title={t('basics-start')}
      onBack={onBack}
      onSubmit={() => save(picked)}
      actions={<SaveButton saving={saving} />}
    >
      <OptionCards
        label={t('basics-start')}
        options={options}
        selected={[picked]}
        disabled={saving}
        arrowsPick={false}
        onPick={save}
      />
    </Question>
  );
};
