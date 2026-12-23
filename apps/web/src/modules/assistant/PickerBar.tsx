import { IconHandMove, IconPointer, IconX } from '@tabler/icons-react';
import { Button, Kbd, Spinner, useToast } from 'erxes-ui';
import { useState } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useTranslation } from 'react-i18next';
import { TargetRings } from './FillRings';
import { type Capture, capturePart, titleOf } from './pageSelection';
import { pickerLimit, PICK_RESULT } from './pickerTab';
import { useBoxes } from './targetBoxes';
import { usePickTargets } from './usePickTargets';

interface Part {
  element: Element;
  key: string;
  title: string;
  capture: Promise<Capture | null>;
}

const isSender = (source: unknown): source is Pick<Window, 'postMessage'> =>
  typeof source === 'object' &&
  source !== null &&
  'postMessage' in source &&
  typeof source.postMessage === 'function';

// Only send the screenshots to the erxes origin that opened this tab.
const finish = (parts: Capture[]) => {
  const source: unknown = window.opener;

  if (isSender(source)) source.postMessage({ type: PICK_RESULT, parts }, window.location.origin);

  window.close();
};

const Ring = ({ element, badge }: { element: Element; badge?: number }) => {
  const boxes = useBoxes([{ name: 'pick', element }]);

  return <TargetRings boxes={boxes} fill {...(badge ? { badge } : {})} />;
};

const useChoices = () => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();
  const [parts, setParts] = useState<Part[]>([]);
  const [selecting, setSelecting] = useState(true);
  const [finishing, setFinishing] = useState(false);
  const remove = (key: string) => setParts((current) => current.filter((part) => part.key !== key));

  const target = usePickTargets(selecting, (element) => {
    if (finishing) return;
    const picked = parts.find((part) => part.element === element);

    if (picked) {
      remove(picked.key);

      return;
    }

    if (parts.length >= pickerLimit) {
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

    setParts((current) => [...current, { element, key, title, capture }]);
  });

  const done = async () => {
    if (!parts.length || finishing) return;
    setFinishing(true);
    const results = await Promise.all(parts.map((part) => part.capture));
    const ready = results.filter((result) => result !== null);

    if (ready.length === parts.length) finish(ready);
    else setFinishing(false);
  };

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
      ignoreEventWhen: (event) =>
        event.isComposing ||
        event.repeat ||
        (event.key === 'Enter' &&
          event.target instanceof Element &&
          Boolean(event.target.closest('[data-picker-bar] button'))),
    },
  );

  return { parts, remove, target, selecting, setSelecting, done, finishing };
};

/** Stays above the workspace as the member moves among pages in the selection tab. */
export const PickerBar = () => {
  const { t } = useTranslation('assistant');
  const { parts, remove, target, selecting, setSelecting, done, finishing } = useChoices();

  return (
    <section
      data-picker-bar
      aria-label={t('select.start', 'Select part of the page')}
      className="relative z-70 flex shrink-0 flex-wrap items-center gap-2 border-b bg-background px-2 py-2 shadow-xs sm:px-3"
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
        {parts.length} / {pickerLimit}
      </output>
      {!parts.length && (
        <p className="flex h-7 min-w-0 items-center text-xs text-muted-foreground max-md:order-last max-md:w-full md:flex-1 md:text-sm">
          {selecting
            ? t('select.hint', 'Click to select. Click again to remove.')
            : t('select.browsing', 'Open a page, then click Select.')}
        </p>
      )}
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
      {parts.length > 0 && (
        <ol className="flex h-7 min-w-0 items-center gap-2 max-md:w-full md:flex-1">
          {parts.map(({ element, key, title }, index) => (
            <li key={key} className="min-w-0 max-w-56">
              <Button
                variant="secondary"
                size="sm"
                className="max-w-full"
                disabled={finishing}
                aria-label={t('attach.remove', 'Remove {{name}}', {
                  name: `${index + 1} ${title}`,
                })}
                onClick={() => remove(key)}
              >
                <span className="truncate">{`${index + 1} ${title}`}</span>
                <IconX />
              </Button>
              {selecting && element.isConnected && <Ring element={element} badge={index + 1} />}
            </li>
          ))}
        </ol>
      )}
      {target && parts.length < pickerLimit && !parts.some((part) => part.element === target) && (
        <Ring element={target} />
      )}
    </section>
  );
};
