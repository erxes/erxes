import { useEffect, useEffectEvent, useState } from 'react';
import { createPortal } from 'react-dom';
import { useHotkeys } from 'react-hotkeys-hook';
import type { Target } from './pageMap';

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

const useDismiss = (onDone: () => void) => {
  const done = useEffectEvent(onDone);

  useHotkeys('escape', onDone, { enableOnFormTags: true, enableOnContentEditable: true });

  useEffect(() => {
    const press = () => done();

    document.addEventListener('pointerdown', press, true);

    return () => document.removeEventListener('pointerdown', press, true);
  }, []);
};

/** Rings the targets, following them as the page scrolls. */
export const TargetRings = ({ targets }: { targets: Target[] }) => {
  const boxes = useBoxes(targets);

  return createPortal(
    <div aria-hidden className="pointer-events-none fixed inset-0 z-62">
      {boxes.map((box) => (
        <div
          key={box.name}
          style={{
            '--pick-top': `${box.top - 4}px`,
            '--pick-left': `${box.left - 4}px`,
            '--pick-width': `${box.width + 8}px`,
            '--pick-height': `${box.height + 8}px`,
          }}
          className="fixed top-(--pick-top) left-(--pick-left) h-(--pick-height) w-(--pick-width) animate-in rounded-md border-2 border-primary bg-primary/10 fade-in"
        />
      ))}
    </div>,
    document.body,
  );
};

/** Rings the fields the assistant filled, until the member presses anywhere. */
export const FillRings = ({ targets, onDone }: { targets: Target[]; onDone: () => void }) => {
  useDismiss(onDone);

  return <TargetRings targets={targets} />;
};
