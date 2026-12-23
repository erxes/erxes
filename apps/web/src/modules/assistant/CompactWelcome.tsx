import { IconClock } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { GENERAL, HaloAvatar, KeyNotice, type Suggestion } from './EmptyState';

const STARTERS: Suggestion[] = [
  ...GENERAL,
  ['suggestion.routine', 'Every Monday at 9:00, summarize new leads', IconClock],
];

/** A blank chat in a tile: the assistant's face and what to ask it with one click. */
export const CompactWelcome = ({
  noKey,
  winking,
  onPick,
  onWink,
}: {
  noKey: boolean;
  winking: boolean;
  onPick: (text: string) => void;
  onWink: (winking: boolean) => void;
}) => {
  const { t } = useTranslation('assistant');

  return (
    <div className="styled-scroll flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
      <div className="m-auto flex w-full max-w-lg flex-col items-center gap-5 py-2 text-center">
        <HaloAvatar size={48} winking={winking} />
        <h3 className="text-lg font-semibold tracking-tight">
          {t('empty.title', 'How can I help?')}
        </h3>
        {noKey ? (
          <KeyNotice />
        ) : (
          <ul
            className="flex flex-wrap justify-center gap-2"
            aria-label={t('empty.suggestions', 'Suggestions')}
            onPointerOver={() => onWink(true)}
            onPointerLeave={() => onWink(false)}
          >
            {STARTERS.map(([key, text, Glyph]) => (
              <li key={key}>
                <Button variant="outline" size="sm" onClick={() => onPick(t(key, text))}>
                  <Glyph />
                  {t(key, text)}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
