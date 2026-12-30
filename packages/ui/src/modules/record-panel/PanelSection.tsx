import {
  createContext,
  type ElementType,
  type ReactNode,
  useCallback,
  useMemo,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/button';
import { cn } from '../../lib/utils';

interface PanelSectionFields {
  showEmpty: boolean;
  /** Counts a row that waits while it is empty; returns how to take it out again. */
  addEmpty: () => () => void;
}

/** The section a `PanelField` is in, which counts and shows its empty rows. */
export const PanelSectionContext = createContext<PanelSectionFields | null>(null);

/**
 * A plain heading that groups the side panel's rows.
 * It separates a record's fields, tags and linked records. Its `empty` `PanelField`s wait behind
 * one "Show 3 empty fields" line. `end` sits right of the title: a count, a small button.
 * A `nested` one groups rows inside another section, or a form's.
 */
export const PanelSection = ({
  title,
  icon: Icon,
  end,
  children,
  nested = false,
}: {
  /** Text, or the link of the record the rows are about. */
  title: ReactNode;
  /** Beside the title, as a plugin's section has it. */
  icon?: ElementType;
  /** Right of the title, such as a count or a button that adds one. */
  end?: ReactNode;
  children: ReactNode;
  nested?: boolean;
}) => {
  const { t } = useTranslation('ui', { keyPrefix: 'record' });
  const [showEmpty, setShowEmpty] = useState(false);
  const [emptyCount, setEmptyCount] = useState(0);

  const addEmpty = useCallback(() => {
    setEmptyCount((count) => count + 1);

    return () => setEmptyCount((count) => count - 1);
  }, []);

  const fields = useMemo(() => ({ showEmpty, addEmpty }), [showEmpty, addEmpty]);

  return (
    <section className={cn('pt-1', !nested && 'border-b last:border-b-0')}>
      <div className={cn('flex items-center justify-between gap-2', nested ? 'h-9' : 'h-11 px-4')}>
        <h3
          className={cn(
            'flex min-w-0 items-center gap-2 text-sm',
            nested
              ? 'font-medium text-muted-foreground in-data-panel-form:font-semibold in-data-panel-form:text-foreground'
              : 'font-semibold',
          )}
        >
          {Icon && <Icon className="size-4 flex-none text-muted-foreground" aria-hidden="true" />}
          <span className="truncate">{title}</span>
        </h3>
        {end && <div className="flex flex-none items-center gap-1 text-sm">{end}</div>}
      </div>
      <div
        data-panel-section
        className={cn(
          'flex min-w-0 flex-col text-sm',
          nested ? 'pb-2 in-data-panel-form:gap-4' : 'px-4 pb-4',
        )}
      >
        <PanelSectionContext value={fields}>{children}</PanelSectionContext>
        {emptyCount > 0 && (
          // Not a native button, which a read-only record's fieldset would disable.
          <Button
            nativeButton={false}
            render={<div />}
            variant="ghost"
            tone="muted"
            aria-expanded={showEmpty}
            className="mt-1 -ml-2 w-fit px-2 font-normal"
            onClick={() => setShowEmpty(!showEmpty)}
          >
            {showEmpty
              ? t('hide-empty', 'Hide empty fields')
              : t('show-empty', 'Show {{count}} empty fields', { count: emptyCount })}
          </Button>
        )}
      </div>
    </section>
  );
};
