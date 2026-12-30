import {
  createContext,
  type ReactNode,
  use,
  useEffectEvent,
  useLayoutEffect,
  useState,
} from 'react';
import { DropOverlay } from '~/modules/assistant/ComposerAttachments';
import { useFileDrop } from '~/modules/assistant/useFileDrop';

type Attach = (files: File[]) => void;

const DropTargetContext = createContext<((attach: Attach | null) => void) | null>(null);

/** The composer takes the files dropped anywhere on its conversation or thread while `enabled`. */
export const useDroppedFiles = (attach: Attach, enabled: boolean) => {
  const setTarget = use(DropTargetContext);
  const onFiles = useEffectEvent(attach);

  // Before the conversation is drawn, so files dropped the moment it shows are taken.
  useLayoutEffect(() => {
    if (!enabled || !setTarget) return;

    setTarget((files) => onFiles(files));

    return () => setTarget(null);
  }, [enabled, setTarget]);
};

/**
 * A conversation or a thread that takes dropped files into the message being written. Without a
 * composer (an archived channel, one only being looked at) it takes none.
 */
export const ChatDropZone = ({ children }: { children: ReactNode }) => {
  const [target, setTarget] = useState<{ attach: Attach } | null>(null);

  const [register] = useState(
    () => (attach: Attach | null) => setTarget(attach ? { attach } : null),
  );

  const { over, dragging, onDragOver, onDragLeave, onDrop } = useFileDrop(
    (files) => target?.attach(files),
    target !== null,
  );

  return (
    <DropTargetContext value={register}>
      <div
        data-dragging={dragging || undefined}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className="relative flex min-h-0 min-w-0 flex-1 flex-col data-dragging:[&_iframe]:pointer-events-none"
      >
        <DropOverlay shown={over} />
        {children}
      </div>
    </DropTargetContext>
  );
};
