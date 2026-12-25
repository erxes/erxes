import { Input } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EMOJI_GROUPS } from './emojis';

/** Every emoji in its groups, found by its words. */
export const EmojiGrid = ({ onPick }: { onPick: (emoji: string) => void }) => {
  const { t } = useTranslation('chat');
  const [search, setSearch] = useState('');
  const words = search.trim().toLowerCase();

  const groups = EMOJI_GROUPS.map((group) => ({
    ...group,
    emojis: words ? group.emojis.filter(([, keywords]) => keywords.includes(words)) : group.emojis,
  })).filter((group) => group.emojis.length);

  return (
    <div className="flex w-72 flex-col">
      <div className="border-b p-2">
        <Input
          type="search"
          value={search}
          placeholder={t('emoji-search', 'Find an emoji')}
          aria-label={t('emoji-search', 'Find an emoji')}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <div className="flex max-h-72 flex-col gap-3 overflow-y-auto p-2">
        {groups.map((group) => (
          <section key={group.key} aria-label={t(`emoji-${group.key}`, group.label)}>
            <h3 className="px-1 pb-1 text-2xs font-medium tracking-wide text-muted-foreground uppercase">
              {t(`emoji-${group.key}`, group.label)}
            </h3>
            <div className="grid grid-cols-8 gap-0.5">
              {group.emojis.map(([emoji, keywords]) => (
                <button
                  key={emoji}
                  type="button"
                  title={keywords.split(' ')[0]}
                  aria-label={keywords.split(' ')[0]}
                  className="flex size-8 items-center justify-center rounded-md text-lg transition-transform hover:scale-110 hover:bg-accent focus-visible:bg-accent focus-visible:outline-hidden"
                  onClick={() => onPick(emoji)}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </section>
        ))}
        {!groups.length && (
          <p className="px-1 py-6 text-center text-sm text-muted-foreground">
            {t('emoji-none', 'No emoji matches')}
          </p>
        )}
      </div>
    </div>
  );
};
