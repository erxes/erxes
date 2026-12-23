import { IconHandMove, IconPointer, IconX } from '@tabler/icons-react';
import { Button, Kbd, Spinner, useToast } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { TargetRings } from './FillRings';
import { type Capture, capturePart, titleOf } from './pageSelection';
import { isChatPage, pickedState, pickingState, useFinishPicking } from './pickerSession';
import { useBoxes } from './targetBoxes';
import { PICK_AREA, usePickTargets } from './usePickTargets';

interface Part {
  element: Element;
  /** Its page. Another page can draw its own part in the same element. */
  pathname: string;
  key: string;
  title: string;
  capture: Promise<Capture | null>;
}

const POPUP = '[role="dialog"], [role="menu"], [role="listbox"]';

const Ring = ({ element, badge }: { element: Element; badge?: number }) => {
  const boxes = useBoxes([{ name: 'pick', element }]);

  return <TargetRings boxes={boxes} fill {...(badge ? { badge } : {})} />;
};

/**
 * Hands the parts to the draft once its page is back, so the page being left never counts as
 * opened. Opening a chat (the browser's Back) cancels.
 */
const useReturn = () => {
  const picking = useAtomValue(pickingState);
  const setPicking = useSetAtom(pickingState);
  const setPicked = useSetAtom(pickedState);
  const { pathname, search } = useLocation();
  const here = pathname + search;
  const onChat = isChatPage(pathname);
  const result = picking?.result ?? null;
  const back = result !== null && (here === picking?.from || here !== result.at);
  // Starting from a chat's page, the bar shows a moment before the page to select from.
  const leftChat = useRef(false);

  const end = useEffectEvent(() => {
    if (picking) setPicked({ owner: picking.owner, parts: result?.parts ?? [] });
    setPicking(null);
  });

  useEffect(() => {
    if (!onChat) leftChat.current = true;

    if (back || (onChat && leftChat.current)) end();
  }, [back, onChat]);
};

const useChoices = (limit: number) => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();
  const { pathname } = useLocation();
  const finish = useFinishPicking();
  const [parts, setParts] = useState<Part[]>([]);
  const [selecting, setSelecting] = useState(true);
  const [finishing, setFinishing] = useState(false);
  const remove = (key: string) => setParts((current) => current.filter((part) => part.key !== key));
  const shown = parts.filter((part) => part.pathname === pathname && part.element.isConnected);

  const target = usePickTargets(selecting && !isChatPage(pathname), (element) => {
    if (finishing) return;

    // The tab or menu that opened this page gives up the focus, so Enter means Done.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();

    const picked = shown.find((part) => part.element === element);

    if (picked) {
      remove(picked.key);

      return;
    }

    if (parts.length >= limit) {
      toast({ title: t('select.limit', 'Remove a selection to choose another.') });

      return;
    }

    const key = crypto.randomUUID();
    const title = titleOf(element, t('select.untitled', 'Part of the page'));

    const capture = capturePart(element, title).catch(() => {
      remove(key);
      toast({
        variant: 'destructive',
        title: t('select.failed', 'Could not select that part of the page'),
      });

      return null;
    });

    setParts((current) => [...current, { element, pathname, key, title, capture }]);
  });

  const done = async () => {
    if (!parts.length || finishing) return;
    setFinishing(true);
    const results = await Promise.all(parts.map((part) => part.capture));
    const ready = results.filter((result) => result !== null);

    if (ready.length === parts.length) finish(ready);
    else setFinishing(false);
  };

  return { parts, shown, remove, target, selecting, setSelecting, done, finishing, finish };
};

type Choices = ReturnType<typeof useChoices>;

/** Enter sends the parts back and Escape cancels, unless the top bar or a popup has the focus. */
const usePickerKeys = ({ selecting, done, finish }: Choices) =>
  useHotkeys(
    'enter, escape',
    (event) => {
      event.stopPropagation();

      if (event.key === 'Escape') finish([]);
      else void done();
    },
    {
      eventListenerOptions: { capture: true },
      enableOnFormTags: selecting,
      enableOnContentEditable: selecting,
      preventDefault: true,
      ignoreEventWhen: ({ key, target, isComposing, repeat }) => {
        if (isComposing || repeat || !(target instanceof Element)) return true;

        if (key === 'Escape') return target.closest(POPUP) !== null;

        return target !== document.body && !(selecting && target.closest(PICK_AREA));
      },
    },
  );

const PartList = ({ choices }: { choices: Choices }) => {
  const { t } = useTranslation('assistant');
  const { parts, shown, remove, selecting, finishing } = choices;

  return (
    <ol className="flex h-7 min-w-0 items-center gap-2 max-md:w-full md:flex-1">
      {parts.map((part, index) => (
        <li key={part.key} className="min-w-0 max-w-56">
          <Button
            variant="secondary"
            size="sm"
            className="max-w-full"
            disabled={finishing}
            aria-label={t('attach.remove', 'Remove {{name}}', {
              name: `${index + 1} ${part.title}`,
            })}
            onClick={() => remove(part.key)}
          >
            <span className="truncate">{`${index + 1} ${part.title}`}</span>
            <IconX />
          </Button>
          {selecting && shown.includes(part) && <Ring element={part.element} badge={index + 1} />}
        </li>
      ))}
    </ol>
  );
};

/**
 * Over the page while the member selects parts of it. It draws first but sits last in the DOM,
 * so a part's remembered position (`stepsTo`) is the same once the bar is gone.
 */
export const PickerBar = ({ limit }: { limit: number }) => {
  const { t } = useTranslation('assistant');
  const choices = useChoices(limit);
  const { parts, shown, target, selecting, setSelecting, done, finishing, finish } = choices;

  useReturn();
  usePickerKeys(choices);

  return (
    <section
      aria-label={t('select.start', 'Select part of the page')}
      className="relative z-10 order-first flex shrink-0 flex-wrap items-center gap-2 border-b bg-background px-2 py-2 sm:px-3"
    >
      <Button
        variant="outline"
        size="sm"
        disabled={finishing}
        onClick={(event) => {
          setSelecting(!selecting);
          event.currentTarget.blur();
        }}
      >
        {selecting ? <IconHandMove /> : <IconPointer />}
        {selecting ? t('select.browse', 'Browse') : t('select.pick', 'Select')}
      </Button>
      <output className="text-sm font-medium tabular-nums">
        {parts.length} / {limit}
      </output>
      <div className="ml-auto flex items-center gap-1 md:order-last">
        <Button size="sm" variant="ghost" onClick={() => finish([])}>
          {t('select.cancel', 'Cancel')}
        </Button>
        <Button size="sm" disabled={!parts.length || finishing} onClick={() => void done()}>
          {finishing && <Spinner />}
          {t('select.done', 'Done')}
          <Kbd aria-hidden className="max-sm:hidden">
            Enter
          </Kbd>
        </Button>
      </div>
      {parts.length > 0 ? (
        <PartList choices={choices} />
      ) : (
        <p className="flex h-7 min-w-0 items-center text-xs text-muted-foreground max-md:w-full md:flex-1 md:text-sm">
          {selecting
            ? t('select.hint', 'Click to select. Click again to remove.')
            : t('select.browsing', 'Open a page, then click Select.')}
        </p>
      )}
      {target && parts.length < limit && !shown.some((part) => part.element === target) && (
        <Ring element={target} />
      )}
    </section>
  );
};
