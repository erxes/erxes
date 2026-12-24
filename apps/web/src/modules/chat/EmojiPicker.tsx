import { IconMoodSmile } from '@tabler/icons-react';
import { Button, IconTip, Popover, Spinner } from 'erxes-ui';
import { type ReactElement, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { lazyNamed } from '~/lib/lazyNamed';

// Every emoji and its words load when the picker first opens.
const EmojiGrid = lazyNamed(() => import('./EmojiGrid'), 'EmojiGrid');

/** A button that opens the emoji picker; the picked emoji goes to `onPick`. */
export const EmojiPicker = ({
  onPick,
  trigger,
  label,
}: {
  onPick: (emoji: string) => void;
  trigger?: ReactElement;
  label?: string;
}) => {
  const { t } = useTranslation('chat');
  const [open, setOpen] = useState(false);
  const name = label ?? t('add-emoji', 'Add emoji');

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <IconTip label={name}>
        <Popover.Trigger
          render={
            trigger ?? (
              <Button type="button" variant="ghost" size="icon" aria-label={name}>
                <IconMoodSmile />
              </Button>
            )
          }
        />
      </IconTip>
      <Popover.Content variant="flush" className="w-auto" align="end">
        <Suspense
          fallback={
            <div className="flex h-80 w-72 items-center justify-center">
              <Spinner />
            </div>
          }
        >
          <EmojiGrid
            onPick={(emoji) => {
              onPick(emoji);
              setOpen(false);
            }}
          />
        </Suspense>
      </Popover.Content>
    </Popover>
  );
};
