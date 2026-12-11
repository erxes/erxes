import { IconLanguage } from '@tabler/icons-react';
import { LANGUAGES } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { OptionCards } from '~/components/OptionCards';
import { ONBOARDING_NS } from '../i18n';
import { Question } from './Question';
import { SaveButton } from './SaveButton';

const OPTIONS = LANGUAGES.map(({ code, label }) => ({
  key: code,
  label,
  icon: IconLanguage,
  lang: code,
}));

export const LanguageStep = ({ onContinue }: { onContinue: () => void }) => {
  const { t, i18n } = useTranslation(ONBOARDING_NS);

  return (
    <Question
      title={t('basics-language')}
      onSubmit={onContinue}
      narrow
      actions={<SaveButton saving={false} />}
    >
      <OptionCards
        look="row"
        label={t('basics-language')}
        options={OPTIONS}
        selected={OPTIONS.map(({ key }) => key).filter((code) => code === i18n.language)}
        arrowsPick={false}
        onPick={(code) => void i18n.changeLanguage(code)}
        onConfirm={onContinue}
      />
    </Question>
  );
};
