import { IconPointer } from '@tabler/icons-react';
import { cn, TabButton } from 'erxes-ui';
import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useFinishPicking } from '~/modules/assistant/pickerSession';
import {
  focusTabByKey,
  handleTabKey,
  middleClickToClose,
  TabCloseButton,
} from './CoreTabAppTabParts';
import { CoreTabTooltip } from './CoreTabTooltip';
import { useCoreTabVertical } from './coreTabSide';

/** On a narrow bar the last tab starts out of sight. */
const showTab = (tab: HTMLDivElement | null) =>
  tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

/**
 * The extra tab a chat's page picker opens after the app tabs. The other tabs change the page it
 * selects from; closing it goes back to the chat.
 */
export const CoreTabPickerTab = ({ appLabel, index }: { appLabel?: string; index: number }) => {
  const { t } = useTranslation('assistant');
  const vertical = useCoreTabVertical();
  const finish = useFinishPicking();
  const cancel = () => finish([]);

  const label = appLabel
    ? t('select.tab', 'Select from {{app}}', { app: appLabel })
    : t('select.start', 'Select part of the page');

  const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = event.currentTarget.closest<HTMLDivElement>('[role="tablist"]');

    focusTabByKey({ current: list }, event, { index, count: index + 1, vertical });
  };

  const tab = (
    <TabButton
      render={
        <div
          ref={showTab}
          role="tab"
          aria-selected
          aria-label={label}
          title={vertical ? undefined : label}
          tabIndex={0}
          {...middleClickToClose(undefined, cancel)}
          onKeyDown={(event) =>
            handleTabKey(event, {
              onSelect: () => undefined,
              onClose: cancel,
              onKeyDown: moveFocus,
            })
          }
        />
      }
      active
      data-active
      variant={vertical ? 'pill' : 'raised'}
      className={cn('group/tab shrink-0', vertical ? 'size-8 justify-center' : 'max-w-64 min-w-24')}
    >
      <IconPointer className="size-4 shrink-0 text-primary-text" />
      {!vertical && (
        <>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <TabCloseButton label={t('select.cancel', 'Cancel')} active onClose={cancel} />
        </>
      )}
    </TabButton>
  );

  return vertical ? <CoreTabTooltip label={label}>{tab}</CoreTabTooltip> : tab;
};
