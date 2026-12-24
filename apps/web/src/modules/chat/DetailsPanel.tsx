import type { ChatChannel } from '@erxes/core-contract';
import { Tabs } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { AboutTab } from './AboutTab';
import { BridgesTab } from './BridgesTab';
import { DETAILS_TABS, type DetailsTab } from './chatState';
import { ConversationHero } from './ConversationHero';
import { MembersTab } from './MembersTab';
import { PinnedTab } from './PinnedTab';
import { PanelTitle } from './PanelTitle';
import { SearchPanel } from './SearchPanel';
import { SharedTab } from './SharedTab';

const isTab = (value: unknown): value is DetailsTab => DETAILS_TABS.some((tab) => tab === value);

/**
 * A conversation's details beside it: about, people, what was shared, pinned messages and
 * connected apps, or the search in it.
 */
export const DetailsPanel = ({
  channel,
  tab,
  onTab,
  onClose,
  onOpenThread,
}: {
  channel: ChatChannel;
  tab: DetailsTab;
  onTab: (tab: DetailsTab) => void;
  onClose: () => void;
  onOpenThread: (id: string) => void;
}) => {
  const { t } = useTranslation('chat');
  const details = t('details', 'Details');

  return (
    <aside
      aria-label={details}
      className="flex min-h-0 w-full flex-col bg-background @5xl/record-panel:w-96 @5xl/record-panel:shrink-0 @5xl/record-panel:border-l"
    >
      <PanelTitle
        title={tab === 'search' ? t('search-in-chat', 'Search in this chat') : details}
        onClose={tab === 'search' ? () => onTab('about') : onClose}
      />
      {tab === 'search' ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <SearchPanel channel={channel} onOpenThread={onOpenThread} />
        </div>
      ) : (
        <DetailsTabs channel={channel} tab={tab} onTab={onTab} onOpenThread={onOpenThread} />
      )}
    </aside>
  );
};

const DetailsTabs = ({
  channel,
  tab,
  onTab,
  onOpenThread,
}: {
  channel: ChatChannel;
  tab: DetailsTab;
  onTab: (tab: DetailsTab) => void;
  onOpenThread: (id: string) => void;
}) => {
  const { t } = useTranslation('chat');
  const bridgeable = channel.kind === 'channel' && channel.canManage;

  return (
    <Tabs
      value={tab}
      onValueChange={(next) => {
        if (isTab(next)) onTab(next);
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="shrink-0 px-2">
        <Tabs.List variant="underline">
          <Tabs.Trigger value="about">{t('about', 'About')}</Tabs.Trigger>
          <Tabs.Trigger value="members">
            {t('people', 'People')}
            <span className="ml-1 text-xs text-muted-foreground tabular-nums">
              {channel.memberCount}
            </span>
          </Tabs.Trigger>
          <Tabs.Trigger value="shared">{t('shared', 'Files')}</Tabs.Trigger>
          <Tabs.Trigger value="pinned">{t('pinned', 'Pinned')}</Tabs.Trigger>
          {bridgeable && <Tabs.Trigger value="apps">{t('apps-short', 'Apps')}</Tabs.Trigger>}
        </Tabs.List>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Tabs.Content value="about">
          <ConversationHero channel={channel} onTab={onTab} />
          <AboutTab channel={channel} />
        </Tabs.Content>
        <Tabs.Content value="shared">
          <SharedTab channel={channel} />
        </Tabs.Content>
        <Tabs.Content value="members">
          <MembersTab channel={channel} />
        </Tabs.Content>
        <Tabs.Content value="pinned">
          <PinnedTab channel={channel} onOpenThread={onOpenThread} />
        </Tabs.Content>
        {bridgeable && (
          <Tabs.Content value="apps">
            <BridgesTab channel={channel} />
          </Tabs.Content>
        )}
      </div>
    </Tabs>
  );
};
