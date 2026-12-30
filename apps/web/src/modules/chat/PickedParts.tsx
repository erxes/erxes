import { useTranslation } from 'react-i18next';
import { PickedTile } from '~/modules/assistant/ComposerAttachments';
import type { usePagePicker } from '~/modules/assistant/usePagePicker';

/** The parts of the page the message will carry. */
export const PickedParts = ({
  picker,
}: {
  picker: Pick<ReturnType<typeof usePagePicker>, 'items' | 'remove'>;
}) => {
  const { t } = useTranslation('chat');

  if (!picker.items.length) return null;

  return (
    <ul
      aria-label={t('sections-to-send', 'Parts of the page to send')}
      className="flex flex-wrap gap-1.5 px-3 pb-1"
    >
      {picker.items.map((item) => (
        <PickedTile key={item.key} item={item} onRemove={() => picker.remove(item.key)} />
      ))}
    </ul>
  );
};
