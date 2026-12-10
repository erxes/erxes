import { useEffect, useRef, useState } from 'react';
import type { Target } from './pageMap';

export interface Box {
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

const sameBox = (a: Box, b: Box | undefined) =>
  b !== undefined &&
  a.name === b.name &&
  a.top === b.top &&
  a.left === b.left &&
  a.width === b.width &&
  a.height === b.height;

const sameBoxes = (a: Box[], b: Box[]) =>
  a.length === b.length && a.every((box, index) => sameBox(box, b[index]));

export const useBoxes = (targets: Target[]) => {
  const [boxes, setBoxes] = useState<Box[]>(() => targets.map(boxOf));
  const shown = useRef(boxes);

  useEffect(() => {
    let frame = 0;

    const track = () => {
      frame = requestAnimationFrame(track);

      if (!targets.every(({ element }) => element.isConnected)) return;

      const now = targets.map(boxOf);

      if (sameBoxes(now, shown.current)) return;

      shown.current = now;
      setBoxes(now);
    };

    frame = requestAnimationFrame(track);

    return () => cancelAnimationFrame(frame);
  }, [targets]);

  return boxes;
};
