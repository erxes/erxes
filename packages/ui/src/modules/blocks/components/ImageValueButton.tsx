import {
  ScreenReaderOnlySubmit,
  useBlockNoteEditor,
  useComponentsContext,
  usePortalElement,
} from '@blocknote/react';
import { type ReactNode, useState } from 'react';

// The popover opens to type a value: its field takes the focus with the value selected, so typing
// replaces it.
const focusWhenShown = (input: HTMLInputElement | null) => {
  input?.focus();
  input?.select();
};

/** In the toolbar of a selected image: a button that opens a popover to type one of its values. */
export const ImageValueButton = ({
  name,
  label,
  icon,
  text,
  selected,
  value,
  placeholder,
  unit,
  onSubmit,
}: {
  name: string;
  label: string;
  icon: ReactNode;
  /** Shown on the button instead of the icon. */
  text?: string;
  /** Whether the button shows as on. */
  selected?: boolean;
  /** What the field starts from. */
  value: string;
  placeholder: string;
  /** Shown at the field's end. */
  unit?: string;
  /** Takes what was typed; false keeps the popover open with it. */
  onSubmit: (typed: string) => boolean;
}) => {
  const editor = useBlockNoteEditor();
  const Components = useComponentsContext();
  const portalElement = usePortalElement();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');

  if (!Components) return null;

  // Closing gives the editor its focus back, so the image stays selected and its toolbar stays.
  const toggle = (next: boolean) => {
    if (next) setDraft(value);
    else editor.focus();

    setOpen(next);
  };

  const submit = () => {
    if (onSubmit(draft)) toggle(false);
  };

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
          icon={text ? undefined : icon}
          isSelected={selected}
          onClick={() => toggle(!open)}
        >
          {text}
        </Components.FormattingToolbar.Button>
      </Components.Generic.Popover.Trigger>
      <Components.Generic.Popover.Content
        className="bn-popover-content bn-form-popover"
        variant="form-popover"
      >
        <Components.Generic.Form.Root onSubmit={submit} submitButton={<ScreenReaderOnlySubmit />}>
          <Components.Generic.Form.TextInput
            name={name}
            icon={icon}
            value={draft}
            ref={focusWhenShown}
            placeholder={placeholder}
            rightSection={unit}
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
