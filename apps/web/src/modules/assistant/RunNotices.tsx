import { IconAlertTriangle, IconCoins } from '@tabler/icons-react';
import { Alert, Button, buttonVariants, cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { usePlan } from '~/modules/saas/usePlan';

export const ChatFailure = ({
  message,
  action,
}: {
  message: string;
  action?: { label: string; onClick: () => void };
}) => {
  const { t } = useTranslation('assistant');

  return (
    <Alert variant="destructive">
      <IconAlertTriangle />
      <Alert.Title>{t('failed', 'The reply stopped')}</Alert.Title>
      <Alert.Description>
        <p>{message}</p>
        {action && (
          <Button className="mt-1 self-start" size="sm" onClick={action.onClick}>
            {action.label}
          </Button>
        )}
      </Alert.Description>
    </Alert>
  );
};

export const OutOfCredits = ({ buyUrl }: { buyUrl: string | null }) => {
  const { t } = useTranslation('assistant');
  const plan = usePlan();
  const href = buyUrl ?? plan.data?.manageUrl;

  return (
    <Alert variant="warning">
      <IconCoins />
      <Alert.Title>{t('credits.out', 'Out of AI credits')}</Alert.Title>
      {href && (
        <Alert.Description>
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants({ size: 'sm' }), 'mt-1 self-start')}
          >
            {t('credits.buy', 'Buy credits')}
          </a>
        </Alert.Description>
      )}
    </Alert>
  );
};
