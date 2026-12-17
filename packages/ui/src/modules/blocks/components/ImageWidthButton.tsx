import {
  ScreenReaderOnlySubmit,
  useBlockNoteEditor,
  useComponentsContext,
  usePortalElement,
} from '@blocknote/react';
import { IconRuler } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { MIN_MEDIA_WIDTH } from './MediaBlockWrapper';

const MAX_IMAGE_WIDTH = 4000;

const widthSchema = z.coerce.number().int().min(MIN_MEDIA_WIDTH).max(MAX_IMAGE_WIDTH);

// The popover opens to type a width: its field takes the focus with the width selected, so typing
// replaces it.
const focusWhenShown = (input: HTMLInputElement | null) => {
  input?.focus();
  input?.select();
};

/** In the toolbar of a custom-sized image: its width in pixels, typed in a popover. */
export const ImageWidthButton = ({
  width,
  onChange,
}: {
  width: number;
  onChange: (width: number) => void;
}) => {
  const editor = useBlockNoteEditor();
  const Components = useComponentsContext();
  const portalElement = usePortalElement();
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');

  if (!Components) return null;

  // Closing gives the editor its focus back, so the image stays selected and its toolbar stays.
  const toggle = (next: boolean) => {
    if (next) setDraft(String(width));
    else editor.focus();

    setOpen(next);
  };

  // A width out of range keeps the popover open with what was typed.
  const submit = () => {
    const parsed = widthSchema.safeParse(draft);

    if (!parsed.success) return;

    onChange(parsed.data);
    toggle(false);
  };

  const label = t('image-size.width', 'Width in pixels');

  return (
    <Components.Generic.Popover.Root
      open={open}
      onOpenChange={toggle}
      portalElement={portalElement}
    >
      <Components.Generic.Popover.Trigger>
        <Components.FormattingToolbar.Button
          className="bn-button"
          label={label}
          mainTooltip={label}
          onClick={() => toggle(!open)}
        >
          {t('image-size.pixels', '{{width}} px', { width })}
        </Components.FormattingToolbar.Button>
      </Components.Generic.Popover.Trigger>
      <Components.Generic.Popover.Content
        className="bn-popover-content bn-form-popover"
        variant="form-popover"
      >
        <Components.Generic.Form.Root onSubmit={submit} submitButton={<ScreenReaderOnlySubmit />}>
          <Components.Generic.Form.TextInput
            name="image-width"
            icon={<IconRuler size={16} />}
            value={draft}
            ref={focusWhenShown}
            placeholder={t('image-size.range', 'Width in pixels, {{min}} to {{max}}', {
              min: MIN_MEDIA_WIDTH,
              max: MAX_IMAGE_WIDTH,
            })}
            rightSection="px"
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              // Escape closes the field only, not a side panel or dialog the editor sits in.
              if (event.key !== 'Escape') return;

              event.preventDefault();
              event.stopPropagation();
              toggle(false);
            }}
          />
        </Components.Generic.Form.Root>
      </Components.Generic.Popover.Content>
    </Components.Generic.Popover.Root>
  );
};
