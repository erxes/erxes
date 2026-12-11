import { type DragEvent, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DATA_PATH_TYPE, DataTargetContext, rangeAt } from './dataTarget';

const carriesPath = (event: DragEvent) => event.dataTransfer.types.includes(DATA_PATH_TYPE);

export const useDataDrop = (
  insert: (path: string, at?: Range | null) => void,
  disabled?: boolean,
) => {
  const targets = useContext(DataTargetContext);
  const [dropping, setDropping] = useState(false);
  const latest = useRef(insert);
  const [target] = useState(() => (path: string) => latest.current(path));

  useLayoutEffect(() => {
    latest.current = insert;
  });

  useEffect(() => () => targets.release(target), [targets, target]);

  const own = () => targets.own(target);

  const onDragOver = (event: DragEvent) => {
    if (disabled || !carriesPath(event)) return;

    event.preventDefault();
    setDropping(true);
  };

  const onDrop = (event: DragEvent) => {
    setDropping(false);

    const path = event.dataTransfer.getData(DATA_PATH_TYPE);

    if (disabled || !path) return;

    event.preventDefault();
    own();
    insert(path, rangeAt(event.clientX, event.clientY));
  };

  return {
    dropping,
    handlers: { onFocus: own, onDragOver, onDragLeave: () => setDropping(false), onDrop },
  };
};
