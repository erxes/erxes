import { messageOf } from '@erxes/core-contract/client';
import { useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

export const useFailed = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { toast } = useToast();

  return (failure: Error) =>
    toast({
      variant: 'destructive',
      title: t('failed', 'Not saved'),
      description: messageOf(failure),
    });
};
