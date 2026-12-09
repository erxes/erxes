import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Input, Label, Spinner, toast } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Session } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { AvatarEditor } from '~/components/AvatarEditor';
import { hasAiProvider } from '~/modules/assistant/providers';
import { useSession } from '~/modules/auth/session';
import { useOnboardingFlow } from '../flow';
import { ONBOARDING_NS } from '../i18n';
import { profileChanges } from '../profile';
import { FINISH_ONBOARDING_KEY, type useFinishOnboarding } from '../useFinishOnboarding';
import { Appear, EASE_OUT_QUAD } from './Appear';
import { ConnectAiCard } from './ConnectAiCard';
import { InviteCard } from './InviteCard';
import { ThemePicker } from './ThemePicker';

const useProfileSave = () => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { user } = useSession();
  const client = useQueryClient();

  const writeUser = (id: string, change: (current: Session['user']) => Session['user']) =>
    client.setQueryData(orpc.auth.me.queryKey(), (current) =>
      current?.user.id === id ? { ...current, user: change(current.user) } : current,
    );

  const onError = (error: unknown) =>
    toast({
      title: t('profile-failed'),
      description: messageOf(error),
      variant: 'destructive',
    });

  const update = useMutation(
    orpc.users.update.mutationOptions({
      onSuccess: (updated) =>
        writeUser(updated.id, (current) => ({
          ...updated,
          avatarUrl: current.avatarUrl,
          onboardedAt: current.onboardedAt ?? updated.onboardedAt,
        })),
      onError,
    }),
  );

  const avatar = useMutation(
    orpc.users.update.mutationOptions({
      onSuccess: (updated) =>
        writeUser(updated.id, (current) => ({ ...current, avatarUrl: updated.avatarUrl })),
      onError,
    }),
  );

  const save = (name: string, then: () => void) => {
    const changes = profileChanges(user, name);

    if (changes) update.mutate(changes, { onSuccess: then });
    else then();
  };

  const saveAvatar = (avatarUrl: string | null) => avatar.mutateAsync({ id: user.id, avatarUrl });

  return { save, saveAvatar, saving: update.isPending || avatar.isPending };
};

const nameErrorKey = (name: string, tried: boolean) =>
  tried && !name.trim() ? 'name-required' : null;

const NameField = ({
  name,
  error,
  disabled,
  onChange,
  onAvatar,
}: {
  name: string;
  error: string | null;
  disabled: boolean;
  onChange: (name: string) => void;
  onAvatar: (url: string | null) => Promise<unknown>;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { user } = useSession();
  const id = useId();
  const errorId = useId();

  return (
    <div className="flex items-end gap-3">
      <AvatarEditor
        src={user.avatarUrl}
        name={name || (user.email ?? '')}
        onSave={onAvatar}
        size="xl"
        className="size-12 shrink-0"
      />
      <div className="flex flex-1 flex-col gap-1.5">
        <Label variant="plain" htmlFor={id}>
          {t('your-name')}
        </Label>
        <Input
          id={id}
          value={name}
          autoComplete="name"
          maxLength={200}
          disabled={disabled}
          aria-required
          aria-invalid={error !== null}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        {error && (
          <p id={errorId} className="text-xs text-destructive-text">
            {error}
          </p>
        )}
      </div>
    </div>
  );
};

const Actions = ({ hasAi, busy }: { hasAi: boolean | undefined; busy: boolean }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { owner } = useOnboardingFlow();

  if (hasAi === undefined) {
    return (
      <Button size="lg" disabled>
        <Spinner size="sm" />
      </Button>
    );
  }

  return (
    <>
      {!hasAi && owner && <InviteCard />}
      <Button type="submit" size="lg" disabled={busy}>
        {busy && <Spinner size="sm" />}
        {hasAi ? t('continue') : t('open-workspace')}
      </Button>
    </>
  );
};

export const EssentialsStep = ({
  hasAi,
  finish,
  name,
  onName,
  onContinue,
}: {
  hasAi: boolean | undefined;
  finish: ReturnType<typeof useFinishOnboarding>;
  name: string;
  onName: (name: string) => void;
  onContinue: () => void;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { organization } = useSession();
  const { owner } = useOnboardingFlow();
  const client = useQueryClient();
  const profile = useProfileSave();
  const [tried, setTried] = useState(false);
  const blank = !name.trim();
  const nameError = nameErrorKey(name, tried);
  const busy = profile.saving || finish.isPending;

  const advance = async () => {
    const listed = await client
      .query({ ...orpc.assistant.providers.queryOptions(), staleTime: 0 })
      .catch(() => client.getQueryData(orpc.assistant.providers.queryKey()));

    if (client.isMutating({ mutationKey: FINISH_ONBOARDING_KEY }) > 0) return;

    if (hasAiProvider(listed)) onContinue();
    else finish.mutate({ via: 'enter' });
  };

  return (
    <Appear
      y={24}
      duration={500}
      easing={EASE_OUT_QUAD}
      className="m-auto flex w-full max-w-md flex-col gap-3"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();

          setTried(true);

          if (hasAi === undefined || blank || busy) return;

          profile.save(name, () => void advance());
        }}
        className="flex flex-col gap-5 rounded-2xl border bg-background p-6 shadow-sm"
      >
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold tracking-tight">
            {t('welcome-title', { organization: organization.name })}
          </h1>
          <p className="text-sm text-muted-foreground">{t('welcome-subtitle')}</p>
        </div>
        <NameField
          name={name}
          error={nameError && t(nameError)}
          disabled={busy}
          onChange={onName}
          onAvatar={profile.saveAvatar}
        />
        <ThemePicker />
        <Actions hasAi={hasAi} busy={busy} />
      </form>
      {hasAi === false && owner && <ConnectAiCard />}
    </Appear>
  );
};
