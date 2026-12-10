import { useMutation } from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { ONBOARDING_NS } from './i18n';

export const useSaveAnswer = () => {
  const { t } = useTranslation(ONBOARDING_NS);

  return useMutation(
    orpc.assistant.saveMemory.mutationOptions({
      onError: (error) =>
        toast({
          title: t('save-failed'),
          description: messageOf(error),
          variant: 'destructive',
        }),
    }),
  );
};
