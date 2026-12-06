import { IconAlertTriangle, IconCoins } from '@tabler/icons-react';
import { Alert, Button, buttonVariants } from 'erxes-ui';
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

export type FailureAction = { label: string; onClick: () => void };

export const OutOfCredits = ({
  buyUrl,
  resume,
}: {
  buyUrl: string | null;
  resume: FailureAction | undefined;
}) => {
  const { t } = useTranslation('assistant');
  const plan = usePlan();
  const href = buyUrl ?? plan.data?.manageUrl;

  return (
    <Alert variant="warning">
      <IconCoins />
      <Alert.Title>{t('credits.out', 'Out of AI credits')}</Alert.Title>
      {(href || resume) && (
        <Alert.Description>
          <div className="mt-1 flex flex-wrap gap-2">
            {href && (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ size: 'sm' })}
              >
                {t('credits.buy', 'Buy credits')}
              </a>
            )}
            {resume && (
              <Button size="sm" variant="outline" onClick={resume.onClick}>
                {resume.label}
              </Button>
            )}
          </div>
        </Alert.Description>
      )}
    </Alert>
  );
};
