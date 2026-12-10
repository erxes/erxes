import { useMutation } from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { MEMORY_CONTENT_MAX } from '@erxes/core-contract/memoryLimits';
import { ONBOARDING_NS } from './i18n';

type AnswerKey = 'business_profile' | 'member_profile' | 'first_goal';

export const saveAnswerKey = (key: AnswerKey) => ['onboarding', 'answer', key];

export const useSaveAnswer = (key: AnswerKey) => {
  const { t } = useTranslation(ONBOARDING_NS);

  return useMutation({
    mutationKey: saveAnswerKey(key),
    mutationFn: (answer: string) =>
      orpc.assistant.saveMemory.call({ key, content: answer.slice(0, MEMORY_CONTENT_MAX) }),
    onError: (error) =>
      toast({
        title: t('save-failed'),
        description: messageOf(error),
        variant: 'destructive',
      }),
  });
};
