import { cn } from 'erxes-ui';
import { useEffect, useEffectEvent } from 'react';
import { createPortal } from 'react-dom';
import { useHotkeys } from 'react-hotkeys-hook';
import type { Target } from './pageMap';
import { type Box, useBoxes } from './targetBoxes';

const useDismiss = (onDone: () => void) => {
  const done = useEffectEvent(onDone);

  useHotkeys('escape', onDone, { enableOnFormTags: true, enableOnContentEditable: true });

  useEffect(() => {
    const press = () => done();

    document.addEventListener('pointerdown', press, true);

    return () => document.removeEventListener('pointerdown', press, true);
  }, []);
};

const Badge = ({ box, children }: { box: Box; children: number }) => (
  <span
    style={{
      '--badge-top': `${Math.max(2, box.top - 14)}px`,
      '--badge-left': `${Math.max(2, box.left - 14)}px`,
    }}
    className="fixed top-(--badge-top) left-(--badge-left) flex size-5 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground ring-2 ring-background"
  >
    {children}
  </span>
);

export const TargetRings = ({
  boxes,
  fill = false,
  pulse = false,
  badge,
}: {
  boxes: Box[];
  fill?: boolean;
  pulse?: boolean;
  badge?: number;
}) =>
  createPortal(
    <div aria-hidden className="pointer-events-none fixed inset-0 z-61">
      {boxes.map((box) => (
        <div key={box.name}>
          <div
            style={{
              '--pick-top': `${box.top - 4}px`,
              '--pick-left': `${box.left - 4}px`,
              '--pick-width': `${box.width + 8}px`,
              '--pick-height': `${box.height + 8}px`,
            }}
            className={cn(
              'fixed top-(--pick-top) left-(--pick-left) h-(--pick-height) w-(--pick-width) rounded-md border-2 border-primary-text',
              fill && 'animate-in bg-primary/10 fade-in',
              pulse && 'target-pulse',
            )}
          />
          {badge !== undefined && <Badge box={box}>{badge}</Badge>}
        </div>
      ))}
    </div>,
    document.body,
  );

/** Rings the fields the assistant filled, until the member presses anywhere. */
export const FillRings = ({ targets, onDone }: { targets: Target[]; onDone: () => void }) => {
  const boxes = useBoxes(targets);

  useDismiss(onDone);

  return <TargetRings boxes={boxes} fill />;
};
