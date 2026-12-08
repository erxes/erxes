import { cn, useToast } from 'erxes-ui';
import { useEffect, useEffectEvent, useState } from 'react';
import { createPortal } from 'react-dom';
import { useHotkeys } from 'react-hotkeys-hook';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { requestPageAction, usePendingPageAction } from './pageActionQueue';
import { isOnPath, isReady, runOnPage, type Target } from './pageMap';

const WAIT_MS = 5000;

const POLL_MS = 150;

const POINT_MS = 8000;

interface Shown {
  key: string;
  targets: Target[];
  note: string | null;
  lasting: boolean;
}

interface Box {
  name: string;
  top: number;
  left: number;
  width: number;
  height: number;
}

const boxOf = ({ name, element }: Target): Box => {
  const { top, left, width, height } = element.getBoundingClientRect();

  return { name, top, left, width, height };
};

const useBoxes = (targets: Target[]) => {
  const [boxes, setBoxes] = useState<Box[]>(() => targets.map(boxOf));

  useEffect(() => {
    let frame = 0;

    const track = () => {
      setBoxes(targets.map(boxOf));
      frame = requestAnimationFrame(track);
    };

    frame = requestAnimationFrame(track);

    return () => cancelAnimationFrame(frame);
  }, [targets]);

  return boxes;
};

const useDismiss = (lasting: boolean, onDone: () => void) => {
  const done = useEffectEvent(onDone);

  useHotkeys('escape', onDone, { enableOnFormTags: true, enableOnContentEditable: true });

  useEffect(() => {
    const press = () => done();

    document.addEventListener('pointerdown', press, true);

    return () => document.removeEventListener('pointerdown', press, true);
  }, []);

  useEffect(() => {
    if (lasting) return undefined;

    const timer = window.setTimeout(() => done(), POINT_MS);

    return () => window.clearTimeout(timer);
  }, [lasting]);
};

const Highlights = ({ shown, onDone }: { shown: Shown; onDone: () => void }) => {
  const boxes = useBoxes(shown.targets);

  useDismiss(shown.lasting, onDone);

  return createPortal(
    <div aria-hidden className="pointer-events-none fixed inset-0 z-50">
      {boxes.map((box, index) => (
        <div
          key={box.name}
          style={{
            '--pick-top': `${box.top - 4}px`,
            '--pick-left': `${box.left - 4}px`,
            '--pick-width': `${box.width + 8}px`,
            '--pick-height': `${box.height + 8}px`,
          }}
          className="fixed top-(--pick-top) left-(--pick-left) h-(--pick-height) w-(--pick-width) animate-in rounded-md border-2 border-primary bg-primary/10 fade-in"
        >
          {index === 0 && shown.note && (
            <span
              className={cn(
                'absolute top-full mt-1.5 w-max max-w-72 rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground shadow-md',
                box.left > window.innerWidth / 2 ? 'right-0' : 'left-0',
              )}
            >
              {shown.note}
            </span>
          )}
        </div>
      ))}
    </div>,
    document.body,
  );
};

const useRunPending = (onShown: (shown: Shown) => void) => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();
  const { pathname } = useLocation();
  const pending = usePendingPageAction();
  const show = useEffectEvent(onShown);

  const report = useEffectEvent((missing: string[]) =>
    toast({
      variant: 'destructive',
      title: t('page-action.missing', 'Not on this page: {{names}}', { names: missing.join(', ') }),
    }),
  );

  useEffect(() => {
    if (!pending || !isOnPath(pending.action, pathname)) return undefined;

    const { key, action } = pending;
    const started = Date.now();

    const timer = window.setInterval(() => {
      if (!isReady(action) && Date.now() - started < WAIT_MS) return;

      window.clearInterval(timer);
      requestPageAction(null);

      const { targets, missing } = runOnPage(action);

      if (missing.length) report(missing);

      const [first] = targets;

      if (!first) return;

      first.element.scrollIntoView({ block: 'center', behavior: 'smooth' });
      show({ key, targets, note: action.note ?? null, lasting: action.kind === 'fill' });
    }, POLL_MS);

    return () => window.clearInterval(timer);
  }, [pending, pathname]);
};

/** Runs the assistant's page actions and draws what they point at or filled. */
export const PageActionHost = () => {
  const [shown, setShown] = useState<Shown | null>(null);

  useRunPending(setShown);

  return shown ? <Highlights key={shown.key} shown={shown} onDone={() => setShown(null)} /> : null;
};
