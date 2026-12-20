import { paths } from '~/lib/paths';
import { IconSettings } from '@tabler/icons-react';
import { Button, cn, Tooltip, buttonVariants } from 'erxes-ui';
import { Link } from 'react-router-dom';
import { AssistantButton } from '~/modules/assistant/AssistantButton';
import { Logo, OrgLogoIcon } from '~/modules/auth/components/Logo';
import { FavoriteStar } from '~/modules/favorites/FavoriteStar';
import { NotificationsBell } from '~/modules/notifications/NotificationsBell';
import { GlobalSearch } from '~/modules/search/GlobalSearch';
import { useSession } from '~/modules/auth/session';
import { SETTINGS_APP, useCoreAppLabel, useNavApps } from './apps';
import { CoreTabAppSwitcher } from './CoreTabAppSwitcher';
import { CoreTabAppTabs } from './CoreTabAppTabs';
import { type CoreTabSide, CoreTabSideContext } from './coreTabSide';
import { CoreTabTooltip } from './CoreTabTooltip';
import { CoreTabUserMenu } from './CoreTabUserMenu';
import { useAppTabs } from './useAppTabs';

/** Away from the edge the bar sits on: a top bar opens down, a right rail opens left. */
const sideOf = (vertical: boolean, atEnd: boolean): CoreTabSide => {
  if (vertical) return atEnd ? 'left' : 'right';

  return atEnd ? 'top' : 'bottom';
};

/** A hairline between the bar's groups; it gives way first when the bar narrows. */
const BarDivider = () => (
  <span aria-hidden className="mx-1.5 h-5 w-px shrink-0 bg-border max-md:hidden" />
);

const HomeLink = ({ vertical }: { vertical: boolean }) => {
  const { organization } = useSession();

  return (
    <CoreTabTooltip label={organization.name}>
      <Link
        to={paths.home}
        aria-label={organization.name}
        className={cn(
          buttonVariants({ size: 'icon', variant: 'nav' }),
          'relative shrink-0',
          // A bar has room for the erxes wordmark; a rail and a phone show the mark.
          !vertical && 'sm:mr-1 sm:h-9 sm:w-auto sm:px-1.5 sm:hover:bg-transparent',
        )}
      >
        {!vertical && <Logo aria-hidden className="h-7! w-auto! text-primary-text max-sm:hidden" />}
        <span
          className={cn(
            'flex size-6 items-center justify-center rounded-md border border-border/60 bg-background shadow-xs [&>svg]:size-4!',
            !vertical && 'sm:hidden',
          )}
        >
          <OrgLogoIcon className="text-primary-text" />
        </span>
      </Link>
    </CoreTabTooltip>
  );
};

/**
 * The only navigation core draws: brand, app switcher, open
 * app tabs, settings and the user menu, as a bar or (sidebar layout) a rail of icons.
 * Each app draws its own sidebar.
 */
export const CoreTab = ({
  vertical = false,
  atEnd = false,
}: {
  vertical?: boolean;
  atEnd?: boolean;
}) => {
  const apps = useNavApps();
  const appLabel = useCoreAppLabel();
  const settingsLabel = appLabel(SETTINGS_APP);
  const { routeApp, tabs, open, close, closeOthers, closeToRight, move } = useAppTabs(apps);
  const Bar = vertical ? 'nav' : 'header';

  return (
    <CoreTabSideContext.Provider value={sideOf(vertical, atEnd)}>
      <Tooltip.Provider delay={300}>
        <Bar
          className={cn(
            'relative z-10 flex shrink-0 items-center gap-1',
            vertical
              ? 'w-12 flex-col px-1.5 py-2'
              : 'h-14 border-b border-border/60 bg-sidebar/75 px-3 shadow-xs backdrop-blur-xl backdrop-saturate-150 max-md:h-12 max-md:gap-0.5 max-md:px-2 group-has-[[data-agent-home]]/layout:border-transparent group-has-[[data-agent-home]]/layout:bg-chart-50 group-has-[[data-agent-home]]/layout:shadow-none group-has-[[data-agent-home]]/layout:backdrop-blur-none dark:group-has-[[data-agent-home]]/layout:bg-chart-950',
            // A frame draws the ground; on a dark frame the icons turn light.
            'group-data-[framed=true]/layout:border-b-0 group-data-[framed=true]/layout:bg-transparent group-data-[framed=true]/layout:shadow-none group-data-[framed=true]/layout:backdrop-blur-none dark:group-data-[framed=true]/layout:text-primary-foreground',
          )}
        >
          <HomeLink vertical={vertical} />
          {!vertical && <BarDivider />}
          <CoreTabAppSwitcher apps={apps} activeId={routeApp?.id} onSelect={open} />
          <CoreTabAppTabs
            tabs={tabs}
            activeId={routeApp?.id}
            onSelect={open}
            onClose={close}
            onCloseOthers={closeOthers}
            onCloseToRight={closeToRight}
            onMove={move}
          />
          <div
            className={cn('flex shrink-0 items-center gap-0.5', vertical ? 'flex-col' : 'md:gap-1')}
          >
            <FavoriteStar appLabel={routeApp && appLabel(routeApp)} />
            <GlobalSearch apps={[...apps, SETTINGS_APP]} appLabel={appLabel} onOpenApp={open} />
            <AssistantButton />
            {!vertical && <BarDivider />}
            <NotificationsBell />
            <CoreTabTooltip label={settingsLabel}>
              <Button
                type="button"
                size="icon"
                variant="nav"
                aria-label={settingsLabel}
                aria-current={routeApp?.id === SETTINGS_APP.id ? 'page' : undefined}
                className="relative shrink-0"
                onClick={() => open(SETTINGS_APP)}
              >
                <IconSettings className="size-4" />
              </Button>
            </CoreTabTooltip>
            <CoreTabUserMenu />
          </div>
        </Bar>
      </Tooltip.Provider>
    </CoreTabSideContext.Provider>
  );
};
