import { IconSettings } from '@tabler/icons-react';
import { Button, cn, Tooltip } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { useNarrowScreen } from '~/modules/appearance/useAppearance';
import { AssistantButton } from '~/modules/assistant/AssistantButton';
import { pickingState } from '~/modules/assistant/pickerSession';
import { ChatButton } from '~/modules/chat/ChatButton';
import { FavoriteStar } from '~/modules/favorites/FavoriteStar';
import { NotificationsBell } from '~/modules/notifications/NotificationsBell';
import { GlobalSearch } from '~/modules/search/GlobalSearch';
import { SETTINGS_APP, useCoreAppLabel, useNavApps } from './apps';
import { AppGridButton, CoreTabAppSwitcher } from './CoreTabAppSwitcher';
import { CoreTabAppTabs } from './CoreTabAppTabs';
import { CoreTabOrganizations } from './CoreTabOrganizations';
import { CoreTabPickerTab } from './CoreTabPickerTab';
import { type CoreTabSide, CoreTabSideContext } from './coreTabSide';
import { CoreTabTooltip } from './CoreTabTooltip';
import { CoreTabUserMenu } from './CoreTabUserMenu';
import { useAppTabs } from './useAppTabs';

/** Away from the edge the bar sits on: a top bar opens down, a right rail opens left. */
const sideOf = (vertical: boolean, atEnd: boolean): CoreTabSide => {
  if (vertical) return atEnd ? 'left' : 'right';

  return atEnd ? 'top' : 'bottom';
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
  const picking = useAtomValue(pickingState) !== null;
  // A phone opens the apps and chat from the tabs at its foot.
  const phone = useNarrowScreen();
  const Bar = vertical ? 'nav' : 'header';

  return (
    <CoreTabSideContext.Provider value={sideOf(vertical, atEnd)}>
      <Tooltip.Provider delay={300}>
        <Bar
          className={cn(
            'relative flex shrink-0 items-center gap-1',
            vertical ? 'w-12 flex-col px-1.5 py-2' : 'h-12 border-b bg-sidebar px-2',
            // A frame draws the ground; on a dark frame the icons turn light.
            'group-data-[framed=true]/layout:border-b-0 group-data-[framed=true]/layout:bg-transparent dark:group-data-[framed=true]/layout:text-primary-foreground',
          )}
        >
          <CoreTabOrganizations />
          {!phone && (
            <CoreTabAppSwitcher apps={apps} activeId={routeApp?.id} onSelect={open}>
              <AppGridButton />
            </CoreTabAppSwitcher>
          )}
          <CoreTabAppTabs
            tabs={tabs}
            activeId={picking ? undefined : routeApp?.id}
            onSelect={open}
            onClose={close}
            onCloseOthers={closeOthers}
            onCloseToRight={closeToRight}
            onMove={move}
            extraTab={
              picking && (
                <CoreTabPickerTab appLabel={routeApp && appLabel(routeApp)} index={tabs.length} />
              )
            }
          />
          <div className={cn('flex shrink-0 items-center gap-0.5', vertical && 'flex-col')}>
            <FavoriteStar appLabel={routeApp && appLabel(routeApp)} />
            <GlobalSearch apps={[...apps, SETTINGS_APP]} appLabel={appLabel} onOpenApp={open} />
            {!picking && <AssistantButton />}
            <NotificationsBell />
            {!picking && !phone && <ChatButton />}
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
