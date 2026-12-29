import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import {
  CardApi,
  ColumnApi,
  DividerApi,
  IconApi,
  ListApi,
  ModalApi,
  RowApi,
  TabsApi,
  TextApi,
} from '@erxes/assistant-catalog';
import { IconX } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Markdown } from '../../Markdown';
import { useUiHost } from '../host';
import { Children, Weighted, weighted } from './children';
import { basicIcon } from './icons';
import { textOf } from './values';

const JUSTIFY = {
  start: 'justify-start',
  center: 'justify-center',
  end: 'justify-end',
  spaceBetween: 'justify-between',
  spaceAround: 'justify-around',
  spaceEvenly: 'justify-evenly',
  stretch: 'justify-stretch',
} as const;

const ALIGN = {
  start: 'items-start',
  center: 'items-center',
  end: 'items-end',
  stretch: 'items-stretch',
} as const;

export const Text = createComponentImplementation(TextApi, ({ props }) => (
  <div
    style={{ '--weight': props.weight }}
    className={cn(
      'min-w-0',
      weighted(props.weight),
      props.variant === 'caption' &&
        'text-xs leading-relaxed text-(--a2-ink-muted) [&_p]:text-xs [&_p]:text-(--a2-ink-muted)',
    )}
  >
    <Markdown text={textOf(props.text)} streaming={false} />
  </div>
));

export const Row = createComponentImplementation(RowApi, ({ props, buildChild }) => (
  <div
    style={{ '--weight': props.weight }}
    className={cn(
      'flex min-w-0 flex-wrap gap-2.5',
      weighted(props.weight),
      JUSTIFY[props.justify ?? 'start'],
      ALIGN[props.align ?? 'stretch'],
    )}
  >
    <Children refs={props.children} build={buildChild} />
  </div>
));

export const Column = createComponentImplementation(ColumnApi, ({ props, buildChild }) => (
  <div
    style={{ '--weight': props.weight }}
    className={cn(
      'flex min-w-0 flex-col gap-3',
      weighted(props.weight),
      JUSTIFY[props.justify ?? 'start'],
      ALIGN[props.align ?? 'stretch'],
    )}
  >
    <Children refs={props.children} build={buildChild} />
  </div>
));

export const List = createComponentImplementation(ListApi, ({ props, buildChild }) => (
  <div
    style={{ '--weight': props.weight }}
    className={cn(
      'flex min-w-0 gap-2.5',
      weighted(props.weight),
      props.direction === 'horizontal' ? 'a2-scroll-x flex-row overflow-x-auto pb-1' : 'flex-col',
      ALIGN[props.align ?? 'stretch'],
    )}
  >
    <Children refs={props.children} build={buildChild} />
  </div>
));

export const SurfaceCard = createComponentImplementation(CardApi, ({ props, buildChild }) => {
  const { stage } = useUiHost();

  return (
    <Weighted weight={props.weight}>
      {stage ? (
        <div className="flex min-w-0 flex-col gap-10">{buildChild(props.child)}</div>
      ) : (
        <div className="a2-card min-w-0 p-5">{buildChild(props.child)}</div>
      )}
    </Weighted>
  );
});

export const SurfaceTabs = createComponentImplementation(TabsApi, ({ props, buildChild }) => {
  const baseId = useId();
  const [selected, setSelected] = useState<string | null>(null);
  const tabs = props.tabs;
  const activeKey = tabs.some((tab) => tab.child === selected) ? selected : tabs[0]?.child;

  const move = (index: number, delta: number) => {
    const next = tabs[(index + delta + tabs.length) % tabs.length];

    if (next) setSelected(next.child);
  };

  return (
    <Weighted weight={props.weight}>
      <div className="flex min-w-0 flex-col gap-3">
        <div role="tablist" className="a2-tablist self-start">
          {tabs.map((tab, index) => {
            const isSelected = tab.child === activeKey;

            return (
              <button
                key={tab.child}
                id={`${baseId}-tab-${index}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`${baseId}-panel-${index}`}
                tabIndex={isSelected ? 0 : -1}
                className="a2-tab"
                onClick={() => setSelected(tab.child)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowRight') move(index, 1);
                  else if (event.key === 'ArrowLeft') move(index, -1);
                }}
              >
                {isSelected && (
                  <span aria-hidden className="size-1.5 rounded-full bg-(--a2-accent)" />
                )}
                {textOf(tab.title)}
              </button>
            );
          })}
        </div>
        {tabs.map((tab, index) => {
          const isSelected = tab.child === activeKey;

          return (
            <div
              key={tab.child}
              id={`${baseId}-panel-${index}`}
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-${index}`}
              hidden={!isSelected}
              className="min-w-0"
            >
              {isSelected && buildChild(tab.child)}
            </div>
          );
        })}
      </div>
    </Weighted>
  );
});

export const Divider = createComponentImplementation(DividerApi, ({ props }) => (
  <hr
    aria-orientation={props.axis === 'vertical' ? 'vertical' : 'horizontal'}
    className={props.axis === 'vertical' ? 'a2-divider-v' : 'a2-divider-h'}
  />
));

export const Icon = createComponentImplementation(IconApi, ({ props }) => {
  const Glyph = basicIcon(props.name);

  if (!Glyph) return null;

  return (
    <span style={{ '--weight': props.weight }} className={cn('a2-icon', weighted(props.weight))}>
      <Glyph aria-hidden className="size-4" stroke={1.85} />
    </span>
  );
});

export const Modal = createComponentImplementation(ModalApi, ({ props, buildChild }) => {
  const { t } = useTranslation('assistant');
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const trigger = triggerRef.current;

    if (!trigger) return;

    const onTrigger = (event: MouseEvent) => {
      event.stopPropagation();
      setOpen(true);
    };

    trigger.addEventListener('click', onTrigger, true);

    return () => trigger.removeEventListener('click', onTrigger, true);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;

    if (open && !dialog.open) dialog.showModal?.();
    else if (!open && dialog.open) dialog.close?.();

    const onBackdrop = (event: MouseEvent) => {
      if (event.target === dialog) setOpen(false);
    };

    dialog.addEventListener('click', onBackdrop);

    return () => dialog.removeEventListener('click', onBackdrop);
  }, [open]);

  return (
    <Weighted weight={props.weight}>
      <span ref={triggerRef} className="inline-flex w-fit">
        {buildChild(props.trigger)}
      </span>
      <dialog
        ref={dialogRef}
        aria-label={t('ui.dialog', 'Details')}
        className="a2ui-root a2-dialog"
        onClose={() => setOpen(false)}
      >
        {open && (
          <>
            <div className="mb-4 flex items-center justify-between border-b border-(--a2-border) pb-3.5">
              <div className="flex items-center gap-2">
                <span aria-hidden className="size-2 rounded-full bg-(--a2-accent)" />
                <span className="text-sm font-semibold tracking-tight text-(--a2-ink)">
                  {t('ui.dialog', 'Details')}
                </span>
              </div>
              <button
                type="button"
                aria-label={t('ui.close', 'Close')}
                className="a2-btn a2-btn-default size-8 p-0!"
                onClick={() => setOpen(false)}
              >
                <IconX aria-hidden className="size-4" />
              </button>
            </div>
            <div className="flex min-w-0 flex-col gap-3">{buildChild(props.content)}</div>
          </>
        )}
      </dialog>
    </Weighted>
  );
});
