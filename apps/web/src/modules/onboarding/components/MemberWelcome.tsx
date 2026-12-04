import { IconSparkles } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Spinner, useScopedHotkeys } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { UserAvatar } from '~/components/UserAvatar';
import { useSession } from '~/modules/auth/session';
import { ONBOARDING_NS } from '../i18n';
import { Appear, EASE_OUT_QUAD } from './Appear';

/**
 * A member joining an organisation someone else set up: they chose their
 * name and password on the invitation page, so one screen greets them and
 * lets them in. Profile, theme and invites stay in settings.
 */
export const MemberWelcome = ({ onDone }: { onDone: () => void }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { user, organization } = useSession();
  const client = useQueryClient();

  const finish = useMutation({
    mutationFn: () => orpc.auth.onboarded.call({}),
    onSuccess: (session) => {
      client.setQueryData(orpc.auth.me.queryKey(), session);
      onDone();
    },
  });

  const open = () => {
    if (!finish.isPending) finish.mutate();
  };

  useScopedHotkeys('enter', open, 'welcome');

  const firstName = user.fullName?.trim().split(/\s+/)[0];

  return (
    <Appear
      y={24}
      duration={500}
      easing={EASE_OUT_QUAD}
      className="flex w-full max-w-sm flex-col items-center gap-8 px-6 text-center"
    >
      <div className="relative">
        <UserAvatar
          name={user.fullName ?? user.email ?? ''}
          src={user.avatarUrl}
          corners="circle"
          size="xl"
          className="size-16"
        />
        <span className="absolute -bottom-1 -right-1 flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground ring-4 ring-background">
          <IconSparkles className="size-4" />
        </span>
      </div>

      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          {firstName
            ? t('member-welcome-name', {
                name: firstName,
                organization: organization.name,
                defaultValue: 'Welcome to {{organization}}, {{name}}',
              })
            : t('member-welcome', {
                organization: organization.name,
                defaultValue: 'Welcome to {{organization}}',
              })}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t(
            'member-welcome-description',
            'Your account is ready. You can change your profile and theme any time in settings.',
          )}
        </p>
      </div>

      <div className="flex w-full flex-col items-center gap-3">
        <Button size="lg" className="w-full" onClick={open} disabled={finish.isPending}>
          {finish.isPending && <Spinner size="sm" />}
          {t('member-open', 'Open workspace')}
        </Button>
        {finish.error && <p className="text-sm text-destructive-text">{messageOf(finish.error)}</p>}
      </div>
    </Appear>
  );
};
