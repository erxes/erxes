import { IconHome } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';
import type { OptionCard } from '~/components/OptionCards';
import { initials, UserAvatar } from '~/components/UserAvatar';
import { AssistantAvatar } from '~/modules/assistant/AssistantAvatar';
import { useCan, useSession } from '~/modules/auth/session';
import { appOfPath, useNavApps } from '~/modules/navigation/apps';
import { ONBOARDING_NS } from '../i18n';
import { startingName } from '../profile';
import { described } from '../setup/basicsChoices';
import { isConcrete, useGoalChoice } from '../setup/goalChoices';
import { onboardingWhoState, useOnboardingScope } from '../state/onboardingState';
import { useWhoOptions } from './WhoStep';

type Option = OptionCard<string>;

const MOST_APPS = 5;

const ROWS = ['w-2/5', 'w-3/5', 'w-1/2'];

const TEAMMATES = ['bg-primary/60', 'bg-info/60', 'bg-success/60'];

const usePreviewApps = (goal: string | null) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { picked } = useGoalChoice(goal);
  const navApps = useNavApps();
  const home: Option = { key: 'home', label: t('home'), icon: IconHome };

  const apps: Option[] = [
    home,
    ...navApps.map(({ id, label, icon }) => ({ key: id, label, icon })),
  ];

  const openId = appOfPath(navApps, picked?.path ?? '')?.id;
  const open = apps.find(({ key }) => key === openId) ?? home;
  const first = apps.slice(0, MOST_APPS);

  return {
    rail: first.includes(open) ? first : [...first.slice(0, -1), open],
    open,
    title: isConcrete(picked) ? picked : home,
  };
};

const firstInitial = (name: string) => initials(name).charAt(0);

const Face = ({ name, className }: { name: string; className: string }) => {
  const { avatarUrl } = useSession().user;

  return avatarUrl ? (
    <UserAvatar name={name} src={avatarUrl} corners="circle" className={className} />
  ) : (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-background',
        className,
      )}
    >
      <span className="flex size-full items-center justify-center rounded-full bg-primary/15 text-2xs font-semibold text-primary-text">
        {firstInitial(name)}
      </span>
    </span>
  );
};

const TopBar = ({ name }: { name: string }) => {
  const { organization } = useSession();

  return (
    <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3.5 py-2.5">
      <span className="flex min-w-0 items-center gap-2">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground">
          {firstInitial(organization.name)}
        </span>
        <span className="truncate text-xs font-semibold text-foreground">{organization.name}</span>
      </span>
      <span className="inline-flex max-w-36 min-w-0 items-center gap-1.5 rounded-full bg-muted/80 py-0.5 pr-2.5 pl-1">
        <Face name={name} className="size-5" />
        <span className="truncate text-2xs font-medium text-foreground">{name}</span>
      </span>
    </div>
  );
};

const Rail = ({ apps, open }: { apps: Option[]; open: Option }) => (
  <div className="flex w-11 shrink-0 flex-col items-center gap-1.5 border-r border-border/60 bg-muted/30 py-3">
    {apps.map(({ key, icon: Icon }) => (
      <span
        key={key}
        className={cn(
          'flex size-7 items-center justify-center rounded-md transition-colors',
          key === open.key
            ? 'bg-primary text-primary-foreground shadow-sm'
            : 'text-muted-foreground',
        )}
      >
        {Icon && <Icon className="size-4" />}
      </span>
    ))}
  </div>
);

const PageTitle = ({ title }: { title: Option }) => {
  const who = described(useAtomValue(onboardingWhoState(useOnboardingScope())), useWhoOptions());

  return (
    <div className="flex min-h-6 flex-wrap items-center justify-between gap-1.5">
      <span className="flex max-w-full min-w-0 items-center gap-1.5 text-foreground">
        {title.icon && <title.icon className="size-4 shrink-0" />}
        <span className="truncate text-xs font-semibold">{title.label}</span>
      </span>
      {who && (
        <span className="max-w-full truncate rounded-full bg-primary/12 px-2 py-0.5 text-2xs font-medium text-primary-text">
          {who}
        </span>
      )}
    </div>
  );
};

const Rows = () => (
  <div className="flex flex-col gap-1.5">
    {ROWS.map((width) => (
      <span
        key={width}
        className="flex items-center gap-2 rounded-lg border border-border/50 bg-muted/35 px-2.5 py-2"
      >
        <span className="size-4 shrink-0 rounded-full bg-muted-foreground/20" />
        <span className={cn('h-1.5 rounded-full bg-muted-foreground/25', width)} />
        <span className="ml-auto h-1.5 w-6 shrink-0 rounded-full bg-muted-foreground/15" />
      </span>
    ))}
  </div>
);

const Team = ({ name, gathered }: { name: string; gathered: boolean }) => (
  <span className="flex items-center -space-x-1.5">
    <span className="z-10 rounded-full ring-2 ring-background">
      <Face name={name} className="size-6" />
    </span>
    {TEAMMATES.map((tint) => (
      <span
        key={tint}
        className={cn(
          'rounded-full bg-background ring-2 ring-background transition-all',
          gathered ? 'size-6' : 'size-5 opacity-60',
        )}
      >
        <span className={cn('block size-full rounded-full', tint)} />
      </span>
    ))}
  </span>
);

const Assistant = () => (
  <span className="flex size-9 shrink-0 items-center justify-center rounded-full ring-1 ring-border">
    <AssistantAvatar size={28} />
  </span>
);

export const WorkspacePreview = ({
  name,
  goal = null,
  onTeam = false,
}: {
  name?: string;
  goal?: string | null;
  onTeam?: boolean;
}) => {
  const { user } = useSession();
  const can = useCan();
  const { rail, open, title } = usePreviewApps(goal);
  const shown = name?.trim() || startingName(user) || (user.email ?? '');

  return (
    <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-white/60 bg-background/85 shadow-2xl shadow-primary/20 backdrop-blur-xl dark:border-white/10 dark:shadow-black/50">
      <TopBar name={shown} />
      <div className="flex min-h-48">
        <Rail apps={rail} open={open} />
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-3.5">
          <PageTitle title={title} />
          <Rows />
          <div className="flex items-center justify-between pt-1">
            <Team name={shown} gathered={onTeam} />
            {can('assistant.chat') && <Assistant />}
          </div>
        </div>
      </div>
    </div>
  );
};
