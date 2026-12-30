import { useEffect, useId, useRef, useState } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/button';
import { Collapsible } from '../../components/collapsible';
import { FieldControlContext } from '../../components/field-control';
import { Spinner } from '../../components/spinner';
import { useConfirm } from '../../hooks/use-confirm';
import { useFocusFirstField } from '../../hooks/use-focus-first-field';
import { isOverlayShown } from '../../hooks/use-page-hotkey';
import { RecordTableInlineCell } from '../record-table/components/RecordTableCellInline';
import { PanelLabel } from './PanelLabel';

/**
 * One field of a form, its label above the control.
 * Its error, or else its hint, is under it. A long label wraps to two lines (the full text on
 * hover) instead of being cut. `htmlFor` names the control by its id, so a click on the label
 * focuses it and a switch toggles. The input, select or picker in the row is named by the label
 * and described by the error or hint, and marked invalid and required with it. A switch stands at
 * the end of its label's line. Short fields pair up in `PanelFormColumns`.
 */
export const PanelFormRow = ({
  label,
  required,
  error,
  hint,
  htmlFor,
  children,
}: {
  label: React.ReactNode;
  required?: boolean;
  error?: string;
  /** What the field takes or does, under the control while it has no error. */
  hint?: React.ReactNode;
  /** The control's id. */
  htmlFor?: string;
  children: React.ReactNode;
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'form' });
  const labelId = useId();
  const messageId = useId();
  const requiredNoteId = useId();
  const LabelTag = htmlFor ? 'label' : 'span';

  const field = {
    control: {
      'aria-labelledby': labelId,
      'aria-describedby': error || hint ? messageId : undefined,
      'aria-invalid': error ? true : undefined,
      'aria-required': required ? true : undefined,
    },
    requiredNoteId: required ? requiredNoteId : undefined,
  };

  return (
    <div className="flex min-w-0 flex-col gap-1 has-[>div>[role=switch]]:grid has-[>div>[role=switch]]:grid-cols-switch has-[>div>[role=switch]]:items-center has-[>div>[role=switch]]:gap-x-4 has-[>div>[role=switch]]:gap-y-0">
      <LabelTag id={labelId} htmlFor={htmlFor} className="min-w-0 text-sm font-medium">
        <PanelLabel tooltip={label}>
          {label}
          {required && (
            <span aria-hidden="true" className="text-destructive-text">
              {' *'}
            </span>
          )}
        </PanelLabel>
      </LabelTag>
      {/* A form's own controls are 36px, alone, in one box as an amount and its currency are, or as a date.
        `data-panel-inline` keeps a smaller control's height, and a row's composite control (a
        rich text editor, a table) lays out its own. `form-edges` gives every control the
        edge of a `bordered` one. */}
      <div className="form-edges relative flex min-h-9 min-w-0 flex-col justify-center text-sm [&>button:not([role=switch],[role=checkbox],[data-panel-inline])]:min-h-9 [&>div:has(>input:not([type=checkbox],[type=radio]))]:h-auto [&>div>[role=combobox]]:min-h-9 [&_[data-date-picker]>button]:min-h-9 [&_[data-date-picker]>div]:h-auto [&_[data-date-picker]_input]:min-h-9 [&>div>input:not([type=checkbox],[type=radio])]:min-h-9 [&>input:not([type=checkbox],[type=radio])]:min-h-9">
        {/* Pickers in the row are named by the label, then their value ("Category No category"). */}
        <RecordTableInlineCell.LabelledBy value={labelId}>
          <FieldControlContext value={field}>{children}</FieldControlContext>
        </RecordTableInlineCell.LabelledBy>
      </div>
      {/* Read in a picker button's description, since a button can't be marked required. */}
      {required && (
        <span id={requiredNoteId} hidden>
          {t('required', 'Required')}
        </span>
      )}
      {error ? (
        <span id={messageId} role="alert" className="text-xs text-destructive-text">
          {error}
        </span>
      ) : (
        hint && (
          <span id={messageId} className="text-xs text-muted-foreground">
            {hint}
          </span>
        )
      )}
    </div>
  );
};

/**
 * Two short `PanelFormRow`s side by side, such as a start and an end date.
 * They stack again when the form is narrower than about 380px.
 */
export const PanelFormColumns = ({ children }: { children: React.ReactNode }) => (
  <div className="grid grid-cols-1 items-start gap-x-3 gap-y-4 @sm:grid-cols-2">{children}</div>
);

/**
 * The optional rest of a long form, folded behind "More details".
 * It opens by itself when Save marks a field in it invalid, so no error stays out of sight.
 */
export const PanelFormMore = ({
  label,
  children,
}: {
  /** In place of "More details", e.g. "Delivery". */
  label?: string;
  children: React.ReactNode;
}) => {
  const { t } = useTranslation('ui', { keyPrefix: 'record' });
  const [open, setOpen] = useState(false);
  const fieldsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fields = fieldsRef.current;

    if (!fields) return undefined;

    const openOnError = () => {
      if (fields.querySelector('[aria-invalid=true], [role=alert]')) setOpen(true);
    };

    const form = fields.closest('form');
    const marked = new MutationObserver(openOnError);

    marked.observe(fields, {
      childList: true,
      subtree: true,
      attributeFilter: ['aria-invalid'],
    });
    // Saved again with the same error, folded away since: nothing in the fields changes then.
    form?.addEventListener('submit', openOnError);

    return () => {
      marked.disconnect();
      form?.removeEventListener('submit', openOnError);
    };
  }, []);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      {/* Not a native button, which a read-only form's fieldset would disable. */}
      <Collapsible.Trigger
        nativeButton={false}
        render={
          <Button
            nativeButton={false}
            render={<div />}
            variant="ghost"
            tone="muted"
            className="-ml-2 w-fit px-2"
          />
        }
      >
        <Collapsible.TriggerIcon />
        {label ?? t('more-details', 'More details')}
      </Collapsible.Trigger>
      <Collapsible.Panel keepMounted>
        <div ref={fieldsRef} className="flex flex-col gap-4 px-0.5 pt-3 pb-1">
          {children}
        </div>
      </Collapsible.Panel>
    </Collapsible>
  );
};

/**
 * Escape while focus is in the form leaves it, once the member agrees to drop what they typed.
 * Returns the ref for the form's root; `bodyRef` holds its fields. A picker, menu or dialog keeps
 * its own Escape: focus is in its popup then, outside the form.
 */
const useEscapeToCancel = (
  bodyRef: React.RefObject<HTMLDivElement | null>,
  onCancel: () => void,
  saving?: boolean,
) => {
  const { t } = useTranslation('common', { keyPrefix: 'form' });
  const { confirm } = useConfirm();
  const touched = useRef(false);

  // Anything typed in the form counts, whatever the control.
  useEffect(() => {
    const body = bodyRef.current;

    const onInput = () => {
      touched.current = true;
    };

    body?.addEventListener('input', onInput);

    return () => body?.removeEventListener('input', onInput);
  }, [bodyRef]);

  return useHotkeys<HTMLDivElement>(
    'esc',
    () => {
      if (!touched.current) {
        onCancel();

        return;
      }

      void confirm({
        message: t('discard-title', 'Discard this draft?'),
        options: {
          description: t('discard-description', 'What you typed here is not saved.'),
          okLabel: t('discard', 'Discard'),
          cancelLabel: t('keep-editing', 'Keep editing'),
          variants: { ok: 'destructive' },
        },
      }).then(onCancel);
    },
    {
      enableOnFormTags: true,
      enableOnContentEditable: true,
      preventDefault: true,
      ignoreEventWhen: (event) =>
        Boolean(saving) || event.defaultPrevented || isOverlayShown(bodyRef.current),
    },
  );
};

/**
 * A new record's form in the side panel: its rows, then Cancel and Save.
 * Nothing is saved until Save. The first field takes focus when it opens; Enter in a field
 * saves, and Escape cancels (asking first once something was typed).
 * In a `PanelSection` it lines up with the section's title, whose padding it takes.
 */
export const PanelFormLayout = ({
  children,
  onCancel,
  saving,
  saveLabel,
  focusFirst = true,
  readOnly = false,
}: {
  children: React.ReactNode;
  onCancel: () => void;
  saving?: boolean;
  saveLabel?: string;
  /** Off for a saved record's own form, which opens to be read first. */
  focusFirst?: boolean;
  /** For a member who may only look: the rows are disabled, without Cancel and Save. */
  readOnly?: boolean;
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const bodyRef = useRef<HTMLDivElement>(null);
  const rootRef = useEscapeToCancel(bodyRef, onCancel, saving);
  const Rows = readOnly ? 'fieldset' : 'div';

  useFocusFirstField(bodyRef, focusFirst && !readOnly);

  return (
    <div
      ref={rootRef}
      className="flex flex-1 min-h-0 flex-col"
      aria-busy={saving ? true : undefined}
    >
      <div
        ref={bodyRef}
        className="flex-1 min-h-0 overflow-y-auto in-data-panel-section:overflow-visible"
      >
        <Rows
          disabled={readOnly || undefined}
          data-panel-form
          className="@container flex min-w-0 flex-col gap-4 px-4 py-5 in-data-panel-section:px-0 in-data-panel-section:pt-1"
        >
          {children}
        </Rows>
      </div>
      {!readOnly && (
        <div
          data-save-bar
          className="sticky bottom-0 flex shrink-0 justify-end gap-2 border-t bg-background px-4 py-3 in-data-panel-section:px-0"
        >
          <Button type="button" variant="ghost" size="lg" disabled={saving} onClick={onCancel}>
            {t('cancel', 'Cancel')}
          </Button>
          <Button type="submit" size="lg" disabled={saving}>
            {saving && <Spinner size="sm" />}
            {saveLabel || t('save', 'Save')}
          </Button>
        </div>
      )}
    </div>
  );
};
