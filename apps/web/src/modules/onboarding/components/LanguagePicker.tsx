import { LANGUAGES } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ONBOARDING_NS } from '../i18n';
import { SegmentedPicker } from './SegmentedPicker';

export const LanguagePicker = () => {
  const { t, i18n } = useTranslation(ONBOARDING_NS);

  return (
    <SegmentedPicker
      label={t('language')}
      segments={LANGUAGES.map(({ code, label }) => ({ value: code, label, lang: code }))}
      picked={i18n.language}
      onPick={(code) => void i18n.changeLanguage(code)}
    />
  );
};
