import { Resizable, Spinner, stored } from 'erxes-ui';
import { useAtom } from 'jotai';
import { type ReactNode, Suspense } from 'react';
import { z } from 'zod';
import { lazyNamed } from '~/lib/lazyNamed';
import { ArtifactCanvasContext, ArtifactThreadContext } from '../artifacts/canvasContext';
import { useCanvas } from './useCanvas';

const ArtifactCanvas = lazyNamed(() => import('../artifacts/ArtifactCanvas'), 'ArtifactCanvas');

const CANVAS = { min: 25, max: 75 };

const canvasSizeState = stored({
  key: 'erxes:assistant:canvas-size',
  schema: z.number().min(CANVAS.min).max(CANVAS.max),
  initial: 50,
});

const Loading = () => (
  <div className="flex flex-1 items-center justify-center">
    <Spinner />
  </div>
);

/** A chat on a page, and beside it when `wide` the canvas with the file a reply made. */
export const CanvasLayout = ({
  threadId,
  wide,
  children,
}: {
  threadId: string | null;
  wide: boolean;
  children: ReactNode;
}) => {
  const canvas = useCanvas(threadId);
  const [size, setSize] = useAtom(canvasSizeState);
  const control = wide ? { shown: canvas.shown?.key ?? null, show: canvas.show } : null;

  return (
    <ArtifactThreadContext value={threadId}>
      <ArtifactCanvasContext value={control}>
        <Resizable.PanelGroup
          orientation="horizontal"
          className="min-w-0 flex-1"
          onLayoutChanged={(layout) => {
            const canvasSize = layout.canvas;

            if (canvasSize !== undefined) {
              setSize(Math.min(CANVAS.max, Math.max(CANVAS.min, Math.round(canvasSize))));
            }
          }}
        >
          <Resizable.Panel id="chat" minSize="30">
            <div className="flex size-full min-w-0 flex-col">{children}</div>
          </Resizable.Panel>
          {control && canvas.shown && (
            <>
              <Resizable.Handle withHandle />
              <Resizable.Panel
                id="canvas"
                defaultSize={`${size}`}
                minSize={`${CANVAS.min}`}
                maxSize={`${CANVAS.max}`}
              >
                <Suspense fallback={<Loading />}>
                  <ArtifactCanvas
                    files={canvas.files}
                    shown={canvas.shown}
                    onShow={canvas.show}
                    onClose={canvas.close}
                  />
                </Suspense>
              </Resizable.Panel>
            </>
          )}
        </Resizable.PanelGroup>
      </ArtifactCanvasContext>
    </ArtifactThreadContext>
  );
};
