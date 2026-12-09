import { IconArrowRight } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Input, Label, Spinner, toast } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Session } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { AvatarEditor } from '~/components/AvatarEditor';
import { useSession } from '~/modules/auth/session';
import { ONBOARDING_NS } from '../i18n';
import { profileChanges } from '../profile';
import { Question } from './Question';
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

export const EssentialsStep = ({
  name,
  onName,
  onContinue,
}: {
  name: string;
  onName: (name: string) => void;
  onContinue: () => void;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { organization } = useSession();
  const profile = useProfileSave();
  const [tried, setTried] = useState(false);
  const nameError = nameErrorKey(name, tried);

  return (
    <Question
      title={t('welcome-title', { organization: organization.name })}
      onSubmit={() => {
        setTried(true);

        if (!name.trim() || profile.saving) return;

        profile.save(name, onContinue);
      }}
      actions={
        <Button type="submit" size="lg" disabled={profile.saving}>
          {profile.saving ? <Spinner size="sm" /> : <IconArrowRight />}
          {t('continue')}
        </Button>
      }
    >
      <div className="flex w-full max-w-md flex-col gap-5">
        <NameField
          name={name}
          error={nameError && t(nameError)}
          disabled={profile.saving}
          onChange={onName}
          onAvatar={profile.saveAvatar}
        />
        <ThemePicker />
      </div>
    </Question>
  );
};
