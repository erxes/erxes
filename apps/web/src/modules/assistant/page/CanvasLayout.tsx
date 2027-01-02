import { Resizable, Sheet, Spinner, stored } from 'erxes-ui';
import { useAtom } from 'jotai';
import { type ReactNode, Suspense, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { lazyNamed } from '~/lib/lazyNamed';
import { ArtifactCanvasContext, ArtifactThreadContext } from '../artifacts/canvasContext';
import { useSidepanel } from '../sidepanel/sidepanelContext';
import { artifactTab } from '../sidepanel/sidepanelTabModel';
import type { SidepanelChat } from '../sidepanel/WorkspaceSidepanel';
import { useCanvas } from './useCanvas';

const WorkspaceSidepanel = lazyNamed(
  () => import('../sidepanel/WorkspaceSidepanel'),
  'WorkspaceSidepanel',
);

/** The panel's width, in percent of the page: how far it drags, and its two sizes by button. */
const CANVAS = { min: 25, max: 70, normal: 42, expanded: 68 };

const canvasSizeState = stored({
  key: 'erxes:assistant:canvas-size',
  schema: z.number().min(CANVAS.min).max(CANVAS.max),
  initial: CANVAS.normal,
});

const Loading = () => (
  <div className="flex size-full items-center justify-center">
    <Spinner />
  </div>
);

type LayoutProps = { chat: SidepanelChat | null; children: ReactNode };

/** The main view and the panel side by side, with a handle between them. */
const Docked = ({ chat, children }: LayoutProps) => {
  const { active } = useSidepanel();
  const [size, setSize] = useAtom(canvasSizeState);
  const panel = useRef<{ resize: (size: string) => void }>(null);
  const expanded = size > (CANVAS.normal + CANVAS.expanded) / 2;

  return (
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
      <Resizable.Panel id="chat" minSize={`${100 - CANVAS.max}`}>
        <div className="flex size-full min-w-0 flex-col">{children}</div>
      </Resizable.Panel>
      {active && (
        <>
          <Resizable.Handle withHandle />
          <Resizable.Panel
            id="canvas"
            panelRef={(handle) => {
              panel.current = handle;
            }}
            defaultSize={`${size}`}
            minSize={`${CANVAS.min}`}
            maxSize={`${CANVAS.max}`}
          >
            <Suspense fallback={<Loading />}>
              <WorkspaceSidepanel
                chat={chat}
                width={{
                  expanded,
                  toggle: () =>
                    panel.current?.resize(`${expanded ? CANVAS.normal : CANVAS.expanded}`),
                }}
              />
            </Suspense>
          </Resizable.Panel>
        </>
      )}
    </Resizable.PanelGroup>
  );
};

/** On narrow screens the panel opens as a sheet. */
const Covered = ({ chat, children }: LayoutProps) => {
  const { t } = useTranslation('assistant');
  const { active, close } = useSidepanel();

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {children}
      <Sheet
        open={active !== null}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <Sheet.View size="lg" aria-label={t('sidepanel.title', 'Side panel')} initialFocus>
          <Suspense fallback={<Loading />}>
            <WorkspaceSidepanel chat={chat} width={null} />
          </Suspense>
        </Sheet.View>
      </Sheet>
    </div>
  );
};

/**
 * A page with its side panel: for `chat`, or null where the page itself is the file tree and only
 * previews open in the panel.
 */
export const SidepanelLayout = ({ chat, children }: LayoutProps) => {
  const Layout = useSidepanel().docked ? Docked : Covered;

  return <Layout chat={chat}>{children}</Layout>;
};

/**
 * A chat on a page with its side panel: the files, the sub-agents and what the replies made. A
 * file a reply makes opens beside the chat; on a narrow screen it stays a card in the chat.
 */
export const CanvasLayout = ({
  threadId,
  actsAs,
  agentName,
  children,
}: Omit<SidepanelChat, 'artifacts'> & { children: ReactNode }) => {
  const { docked, active, show } = useSidepanel();

  const artifacts = useCanvas(threadId, (file) => {
    if (docked && threadId !== null) show(artifactTab(threadId, file));
  });

  const chat = { threadId, actsAs, agentName, artifacts };

  const control = docked
    ? {
        shown: active?.kind === 'artifact' ? active.key : null,
        show: (key: string) => {
          const file = artifacts.find((artifact) => artifact.key === key);

          if (file && threadId !== null) show(artifactTab(threadId, file));
        },
      }
    : null;

  return (
    <ArtifactThreadContext value={threadId}>
      <ArtifactCanvasContext value={control}>
        <SidepanelLayout chat={chat}>{children}</SidepanelLayout>
      </ArtifactCanvasContext>
    </ArtifactThreadContext>
  );
};
