import {
  IconFile,
  IconH1,
  IconH2,
  IconH3,
  IconLetterT,
  IconList,
  IconListCheck,
  IconListNumbers,
  IconMicrophone,
  IconMoodHappy,
  IconPhoto,
  IconQuote,
  IconTable,
  IconVideo,
} from '@tabler/icons-react';
import type React from 'react';
import { useTranslation } from 'react-i18next';
import { SuggestionMenu, SuggestionMenuItem } from './SuggestionMenu';
import type { DefaultReactSuggestionItem, SuggestionMenuProps } from '@blocknote/react';

/** A suggestion menu's list: each item's icon and title, and a line while it loads or is empty. */
const SuggestionList = ({
  items,
  selectedIndex,
  loadingState,
  onItemClick,
  iconOf,
  loading,
  empty,
}: SuggestionMenuProps<DefaultReactSuggestionItem> & {
  iconOf: (item: DefaultReactSuggestionItem) => React.ReactNode;
  loading: string;
  empty: string;
}) => (
  <SuggestionMenu className="max-h-72 [&>div]:max-h-popup">
    {items.map((item, index) => (
      <SuggestionMenuItem
        isSelected={selectedIndex === index}
        key={item.title}
        onClick={() => onItemClick?.(item)}
      >
        <span className="flex items-center gap-2 [&>svg]:size-4 [&>svg]:shrink-0">
          {iconOf(item)}
          {item.title}
        </span>
        <span className="text-2xs font-normal text-muted-foreground">
          {item.badge?.replace(/-/g, ' ')}
        </span>
      </SuggestionMenuItem>
    ))}
    {loadingState !== 'loaded' && (
      <output className="block p-2 text-sm text-muted-foreground">{loading}</output>
    )}
    {loadingState === 'loaded' && items.length === 0 && (
      <p className="p-2 text-sm text-muted-foreground">{empty}</p>
    )}
  </SuggestionMenu>
);

/** The `/` menu: formatting commands and the caller's own items. */
export const SlashMenu = (props: SuggestionMenuProps<DefaultReactSuggestionItem>) => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });

  return (
    <SuggestionList
      {...props}
      iconOf={(item) => icons.get(item.title) ?? item.icon}
      loading={t('loading-commands', 'Loading commands…')}
      empty={t('no-commands', 'No commands found.')}
    />
  );
};

/** The `@` menu: the people the caller lets the member mention. */
export const MentionMenu = (props: SuggestionMenuProps<DefaultReactSuggestionItem>) => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });

  return (
    <SuggestionList
      {...props}
      iconOf={(item) => item.icon}
      loading={t('loading-people', 'Loading people…')}
      empty={t('no-people', 'No one found.')}
    />
  );
};

// Our icons for BlockNote's default slash menu items, by item title.
const icons = new Map([
  ['Heading 1', <IconH1 key="h1" />],
  ['Heading 2', <IconH2 key="h2" />],
  ['Heading 3', <IconH3 key="h3" />],
  ['Numbered List', <IconListNumbers key="numbered-list" />],
  ['Bullet List', <IconList key="bullet-list" />],
  ['Check List', <IconListCheck key="check-list" />],
  ['Paragraph', <IconLetterT key="paragraph" />],
  ['Table', <IconTable key="table" />],
  ['Image', <IconPhoto key="image" />],
  ['Video', <IconVideo key="video" />],
  ['Audio', <IconMicrophone key="audio" />],
  ['File', <IconFile key="file" />],
  ['Emoji', <IconMoodHappy key="emoji" />],
  ['Quote', <IconQuote key="quote" />],
]);
