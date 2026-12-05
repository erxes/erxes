import { IconPlugConnected } from '@tabler/icons-react';
import { Alert, buttonVariants, cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { useErxesAiOnly } from '~/modules/assistant/providers';

export const NoProvider = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const erxesAiOnly = useErxesAiOnly();

  return (
    <Alert variant="warning">
      <IconPlugConnected />
      <Alert.Title>
        {erxesAiOnly
          ? t('runs-on-erxes-unavailable', 'erxes AI is not available right now.')
          : t('no-provider', 'No AI provider connected')}
      </Alert.Title>
      {!erxesAiOnly && (
        <Alert.Description>
          <Link
            to={paths.settings.aiIntegrations}
            className={cn(buttonVariants({ size: 'sm' }), 'mt-1 self-start')}
          >
            {t('connect-ai', 'Connect AI')}
          </Link>
        </Alert.Description>
      )}
    </Alert>
  );
};
