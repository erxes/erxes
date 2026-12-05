import {
  type AssistantAppearance,
  AssistantAvatarBody,
  AssistantAvatarColor,
  AssistantAvatarExpression,
} from '@erxes/core-contract';
import { IconMoodSmile } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cn,
  IconTip,
  PageContainer,
  PageHeader,
  ScrollArea,
  Skeleton,
  ToggleGroup,
  useToast,
  AppBreadcrumb,
} from 'erxes-ui';
import { type ComponentType, Suspense, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { BloubAvatar, appearanceQuery } from '~/modules/assistant/AssistantAvatar';
import { COLORS } from '~/modules/assistant/bloub/colors';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';

interface Choice {
  id: string;
  label: string;
  look: AssistantAppearance;
}

const Picker = ({
  title,
  value,
  choices,
  onPick,
  className,
  item,
}: {
  title: string;
  value: string;
  choices: Choice[];
  onPick: (next: AssistantAppearance) => void;
  className?: string;
  item: ComponentType<{ choice: Choice }>;
}) => {
  const Item = item;

  const heading = useId();

  return (
    <section className="flex flex-col gap-2">
      <h2 id={heading} className="text-sm font-medium">
        {title}
      </h2>
      <ToggleGroup
        aria-labelledby={heading}
        className={className ?? 'flex-wrap justify-start'}
        value={[value]}
        onValueChange={([next]) => {
          const picked = choices.find((choice) => choice.id === next);

          if (picked) onPick(picked.look);
        }}
      >
        {choices.map((choice) => (
          <Item key={choice.id} choice={choice} />
        ))}
      </ToggleGroup>
    </section>
  );
};

const AvatarItem = ({ choice }: { choice: Choice }) => (
  <IconTip label={choice.label}>
    <ToggleGroup.Item value={choice.id} aria-label={choice.label} size="icon" className="size-12">
      <span className="flex">
        <BloubAvatar size={40} animated={false} appearance={choice.look} />
      </span>
    </ToggleGroup.Item>
  </IconTip>
);

const SwatchItem = ({ choice }: { choice: Choice }) => (
  <IconTip label={choice.label}>
    <ToggleGroup.Item value={choice.id} aria-label={choice.label} size="icon" className="size-10">
      <span
        aria-hidden
        className={cn(
          'size-6 rounded-full ring-1 ring-border',
          choice.look.color === 'ink'
            ? 'bg-linear-135 from-foreground from-50% to-background to-50%'
            : 'bg-(--swatch)',
        )}
        style={{ '--swatch': COLORS[choice.look.color] }}
      />
    </ToggleGroup.Item>
  </IconTip>
);

const FaceItem = ({ choice }: { choice: Choice }) => (
  <ToggleGroup.Item value={choice.id} aria-label={choice.label} className="h-auto">
    <span className="flex flex-col items-center gap-1 py-2">
      <BloubAvatar size={56} animated={false} appearance={choice.look} />
      <span aria-hidden className="text-xs text-muted-foreground">
        {choice.label}
      </span>
    </span>
  </ToggleGroup.Item>
);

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
  const pick = (next: AssistantAppearance) => update.mutate(next);

  return (
    <>
      <figure className="flex flex-col items-center gap-3 rounded-lg border py-8">
        <BloubAvatar size={128} appearance={appearance} follow label={t('preview', 'Preview')} />
        <figcaption className="text-sm text-muted-foreground">{t('preview', 'Preview')}</figcaption>
      </figure>
      <Picker
        title={t('body', 'Shape')}
        value={appearance.body}
        onPick={pick}
        choices={AssistantAvatarBody.options.map((id) => ({
          id,
          label: t(`bodies.${id}`),
          look: { ...appearance, body: id },
        }))}
        item={AvatarItem}
      />
      <Picker
        title={t('color', 'Color')}
        value={appearance.color}
        onPick={pick}
        choices={AssistantAvatarColor.options.map((id) => ({
          id,
          label: t(`colors.${id}`),
          look: { ...appearance, color: id },
        }))}
        item={SwatchItem}
      />
      <Picker
        title={t('expression', 'Resting expression')}
        value={appearance.expression}
        onPick={pick}
        className="grid grid-cols-4 sm:grid-cols-8"
        choices={AssistantAvatarExpression.options.map((id) => ({
          id,
          label: t(`expressions.${id}`),
          look: { ...appearance, expression: id },
        }))}
        item={FaceItem}
      />
    </>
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
