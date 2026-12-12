import { IconChevronRight } from '@tabler/icons-react';
import { Button, Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ONBOARDING_NS } from '../i18n';

export const SaveButton = ({ saving, skip = false }: { saving: boolean; skip?: boolean }) => {
  const { t } = useTranslation(ONBOARDING_NS);

  return (
    <Button
      type="submit"
      size="pill"
      variant={skip ? 'ghost' : 'default'}
      tone={skip ? 'muted' : undefined}
      disabled={saving}
    >
      {t(skip ? 'skip-step' : 'continue')}
      {saving ? <Spinner size="sm" /> : <IconChevronRight />}
    </Button>
  );
};
