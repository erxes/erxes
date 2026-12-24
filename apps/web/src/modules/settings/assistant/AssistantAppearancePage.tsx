import type { AssistantAppearance } from '@erxes/core-contract';
import { IconMoodSmile } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageContainer, PageHeader, ScrollArea, Skeleton, useToast, AppBreadcrumb } from 'erxes-ui';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { BloubAvatar, appearanceQuery } from '~/modules/assistant/AssistantAvatar';
import { BloubPicker } from '~/modules/assistant/BloubPicker';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';

const AppearanceEditor = ({ saved }: { saved: AssistantAppearance }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'appearance' });
  const { toast } = useToast();
  const client = useQueryClient();

  const update = useMutation(
    orpc.assistant.updateAppearance.mutationOptions({
      onSuccess: (next) => client.setQueryData(appearanceQuery().queryKey, next),
      onError: (error) => toast({ variant: 'destructive', title: messageOf(error) }),
    }),
  );

  const appearance = update.isPending && update.variables ? update.variables : saved;

  return (
    <BloubPicker
      value={appearance}
      onChange={(next) => update.mutate(next)}
      preview={
        <figure className="flex flex-col items-center gap-3 rounded-lg border py-8">
          <BloubAvatar size={128} appearance={appearance} follow label={t('preview', 'Preview')} />
          <figcaption className="text-sm text-muted-foreground">
            {t('preview', 'Preview')}
          </figcaption>
        </figure>
      }
    />
  );
};

const EditorSkeleton = () => (
  <>
    <Skeleton className="h-52 w-full" />
    <Skeleton className="h-16 w-full" />
    <Skeleton className="h-12 w-full" />
    <Skeleton className="h-48 w-full" />
  </>
);

export const AssistantAppearancePage = () => {
  const { t } = useTranslation('assistant', { keyPrefix: 'appearance' });
  const canChat = useCan()('assistant.chat');
  const appearance = useQuery({ ...appearanceQuery(), enabled: canChat });

  if (!canChat) return <Navigate to={paths.settings.root} replace />;

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              {
                label: t('title', 'Assistant look'),
                to: paths.settings.assistantLook,
                icon: IconMoodSmile,
              },
            ]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="flex-1">
        <div className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
          <QueryState query={appearance}>
            {(saved) => (
              <Suspense fallback={<EditorSkeleton />}>
                <AppearanceEditor saved={saved} />
              </Suspense>
            )}
          </QueryState>
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
