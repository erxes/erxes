import { IconGridDots } from '@tabler/icons-react';
import { Button, Popover } from 'erxes-ui';
import { type ReactNode, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { lazyNamed } from '~/lib/lazyNamed';
import type { NavApp } from './apps';
import { useCoreTabSide } from './coreTabSide';
import { CoreTabTooltip } from './CoreTabTooltip';

// Loaded when the switcher first opens: the top bar is in every page's shell.
const FavoritesList = lazyNamed(() => import('~/modules/favorites/FavoritesList'), 'FavoritesList');

const AppGroup = ({
  label,
  apps,
  activeId,
  onSelect,
}: {
  label: string;
  apps: NavApp[];
  activeId?: string;
  onSelect: (app: NavApp) => void;
}) =>
  apps.length ? (
    <section className="py-1 first:pt-0">
      <h2 className="flex h-7 items-center px-2 text-3xs font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </h2>
      <div className="grid grid-cols-2 gap-0.5">
        {apps.map((app) => {
          const Icon = app.icon;
          const active = app.id === activeId;

          return (
            <Button
              key={app.id}
              type="button"
              variant="nav"
              aria-current={active ? 'page' : undefined}
              className="h-8 min-w-0 justify-start"
              onClick={() => onSelect(app)}
            >
              <Icon className="size-4 shrink-0" />
              <span className="truncate">{app.label}</span>
            </Button>
          );
        })}
      </div>
    </section>
  ) : null;

/** The top bar's way to every app. */
export const AppGridButton = () => {
  const { t } = useTranslation('common', { keyPrefix: 'navigation' });

  return (
    <CoreTabTooltip label={t('open-app', 'Open app')}>
      <Popover.Trigger
        render={
          <Button
            type="button"
            size="icon"
            variant="nav"
            aria-label={t('open-app', 'Open app')}
            className="relative shrink-0"
          />
        }
      >
        <IconGridDots className="size-4" />
      </Popover.Trigger>
    </CoreTabTooltip>
  );
};

/** The member's favorites, then every app and plugin, grouped, opened by `children`'s trigger. */
export const CoreTabAppSwitcher = ({
  apps,
  activeId,
  onSelect,
  onLeave,
  children,
}: {
  apps: NavApp[];
  activeId?: string;
  onSelect: (app: NavApp) => void;
  /** An app or a favorite was picked. */
  onLeave?: () => void;
  children: ReactNode;
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'navigation' });
  const [open, setOpen] = useState(false);
  const side = useCoreTabSide();

  const leave = () => {
    setOpen(false);
    onLeave?.();
  };

  const select = (app: NavApp) => {
    leave();
    onSelect(app);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {children}
      <Popover.Content align="start" side={side} sideOffset={8} variant="compact" className="w-80">
        <Suspense fallback={null}>
          <FavoritesList onOpen={leave} />
        </Suspense>
        <AppGroup
          label={t('plugins', 'Plugins')}
          apps={apps.filter((app) => app.kind === 'plugin')}
          activeId={activeId}
          onSelect={select}
        />
        <AppGroup
          label={t('core-modules', 'Core modules')}
          apps={apps.filter((app) => app.kind === 'core')}
          activeId={activeId}
          onSelect={select}
        />
      </Popover.Content>
    </Popover>
  );
};
