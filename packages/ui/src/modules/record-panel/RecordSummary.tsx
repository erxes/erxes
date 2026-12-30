import { IconDots } from '@tabler/icons-react';
import {
  type ComponentProps,
  type ReactNode,
  type SubmitEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
} from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/button';
import { DropdownMenu } from '../../components/dropdown-menu';
import { Spinner } from '../../components/spinner';
import { useFocusFirstField } from '../../hooks/use-focus-first-field';
import { isOverlayShown } from '../../hooks/use-page-hotkey';
import { cn, mergeRefs } from '../../lib/utils';

/** How urgent a fact or a next step reads. */
export type TRecordTone = 'default' | 'info' | 'success' | 'warning' | 'destructive';

/** One number or word of a record's `RecordFacts`. */
export type TRecordFact = {
  label: string;
  value: ReactNode;
  /** Colours the value, e.g. `destructive` for an overdue date. */
  tone?: TRecordTone;
};

const FACT_TONE: Record<TRecordTone, string> = {
  default: '',
  info: 'text-info-text',
  success: 'text-success-text',
  warning: 'text-warning-text',
  destructive: 'text-destructive-text',
};

/**
 * A record's two to four key facts.
 * They come first in its `Summary` slot: an order's total, paid and left to pay; a stay's nights
 * and balance. What needs editing stays a `PanelField`.
 */
export const RecordFacts = ({ facts }: { facts: TRecordFact[] }) => (
  <div className="@container">
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg bg-muted/60 px-4 py-3 @md:flex @md:flex-wrap @md:gap-x-12">
      {facts.map((fact) => (
        <div key={fact.label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{fact.label}</dt>
          <dd
            className={cn(
              'text-sm font-semibold wrap-anywhere tabular-nums @md:truncate',
              FACT_TONE[fact.tone ?? 'default'],
            )}
          >
            {fact.value}
          </dd>
        </div>
      ))}
    </dl>
  </div>
);

const STEP_TONE: Record<TRecordTone, string> = {
  default: 'bg-muted/50',
  info: 'border-info/30 bg-info/5',
  success: 'border-success/30 bg-success/5',
  warning: 'border-warning/40 bg-warning/5',
  destructive: 'border-destructive/30 bg-destructive/5',
};

/**
 * What to do with the record now.
 * It sits in the `Summary` slot: a sentence, one or two buttons, and the rest behind "More".
 * `<RecordNextStep text="₮240,000 left to pay" tone="warning" more={items}>
 * <Button size="lg">Take payment</Button></RecordNextStep>`. `more` is `DropdownMenu.Item`s. An
 * action that asks something first swaps the step for a `RecordActionForm`.
 */
export const RecordNextStep = ({
  text,
  tone = 'default',
  more,
  children,
}: {
  text: ReactNode;
  tone?: TRecordTone;
  /** `DropdownMenu.Item`s of the less usual actions. */
  more?: ReactNode;
  /** One or two `Button size="lg"`: the first the usual one, the second `variant="outline"`. */
  children?: ReactNode;
}) => {
  const { t } = useTranslation('ui', { keyPrefix: 'record' });

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-4 py-3',
        STEP_TONE[tone],
      )}
    >
      <p className="min-w-32 flex-1 text-sm font-medium">{text}</p>
      <div className="flex flex-wrap items-center gap-2">
        {children}
        {more && (
          <DropdownMenu>
            <DropdownMenu.Trigger
              render={
                <Button
                  variant="outline"
                  size="icon-lg"
                  aria-label={t('more-actions', 'More actions')}
                />
              }
            >
              <IconDots />
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end" className="min-w-52">
              {more}
            </DropdownMenu.Content>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
};

/**
 * An action's few questions, asked at the top of the record.
 * It takes the `RecordNextStep`'s place while the record stays in view: check in, take payment,
 * reschedule, return. Rows are `PanelFormRow`s. Enter or its button submits and Escape or Cancel
 * leaves; never a Dialog. It takes a form's other props: `noValidate={false}` lets the browser
 * check `required` and `min`.
 */
export const RecordActionForm = ({
  title,
  submitLabel,
  destructive = false,
  saving = false,
  onSubmit,
  onCancel,
  children,
  ref,
  ...props
}: Omit<ComponentProps<'form'>, 'className' | 'title' | 'aria-labelledby' | 'aria-busy'> & {
  title: string;
  /** What the button does, e.g. "Take ₮240,000"; the title when left out. */
  submitLabel?: string;
  /** The action takes something away: a red button. */
  destructive?: boolean;
  saving?: boolean;
  onSubmit: ComponentProps<'form'>['onSubmit'];
  onCancel: () => void;
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const titleId = useId();
  const fieldsRef = useRef<HTMLDivElement>(null);

  useFocusFirstField(fieldsRef);

  // In braces: Chrome's scrollIntoView returns a promise, which is no clean-up.
  useEffect(() => {
    fieldsRef.current?.closest('form')?.scrollIntoView({ block: 'nearest' });
  }, []);

  const formRef = useHotkeys<HTMLFormElement>(
    'esc',
    (event) => {
      // The panel behind has an Escape of its own.
      event.stopPropagation();
      onCancel();
    },
    {
      enableOnFormTags: true,
      enableOnContentEditable: true,
      preventDefault: true,
      ignoreEventWhen: (event) =>
        saving || event.defaultPrevented || isOverlayShown(fieldsRef.current),
    },
  );

  // One callback, so the caller's ref is not let go and set again on every render.
  const attach = useMemo(() => mergeRefs(formRef, ref), [formRef, ref]);

  return (
    <form
      noValidate
      {...props}
      ref={attach}
      aria-labelledby={titleId}
      aria-busy={saving || undefined}
      className="@container flex flex-col gap-4 rounded-lg border bg-background p-4 shadow-sm"
      onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (!saving) onSubmit?.(event);
      }}
    >
      <h3 id={titleId} className="text-sm font-semibold">
        {title}
      </h3>
      <div ref={fieldsRef} data-panel-form className="flex flex-col gap-4">
        {children}
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="lg" disabled={saving} onClick={onCancel}>
          {t('cancel', 'Cancel')}
        </Button>
        <Button
          type="submit"
          size="lg"
          variant={destructive ? 'destructive' : 'default'}
          disabled={saving}
        >
          {saving && <Spinner size="sm" />}
          {submitLabel ?? title}
        </Button>
      </div>
    </form>
  );
};
