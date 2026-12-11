import { IconChevronRight } from '@tabler/icons-react';
import { Button, Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ONBOARDING_NS } from '../i18n';

export const SaveButton = ({ saving, disabled }: { saving: boolean; disabled?: boolean }) => {
  const { t } = useTranslation(ONBOARDING_NS);

  return (
    <Button type="submit" size="pill" disabled={saving || disabled}>
      {t('continue')}
      {saving ? <Spinner size="sm" /> : <IconChevronRight />}
    </Button>
  );
};
