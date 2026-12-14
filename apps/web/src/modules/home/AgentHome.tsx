import { IconCalendarEvent, IconPencil, IconSparkles } from '@tabler/icons-react';
import { ToggleGroup, useFormat } from 'erxes-ui';
import { Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { lazyNamed } from '~/lib/lazyNamed';
import { useMemberAppearance } from '~/modules/appearance/useAppearance';
import { useGreeting } from '~/lib/useGreeting';
import { Composer, type ComposerMessage } from '~/modules/assistant/Composer';
import { DropOverlay } from '~/modules/assistant/ComposerAttachments';
import { GENERAL, HaloAvatar, KeyNotice } from '~/modules/assistant/EmptyState';
import { useAttachments } from '~/modules/assistant/useAttachments';
import { useFileDrop } from '~/modules/assistant/useFileDrop';
import { useModelRun } from '~/modules/assistant/useModelRun';
import { HOME_NS } from './i18n';
import { RecentChats } from './RecentChats';

// WebGL and its shader load after the page paints; the ground colour stands in until then.
const Sky = lazyNamed(() => import('./Sky'), 'Sky');

const modes = [
  ['ask', IconSparkles],
  ['plan', IconCalendarEvent],
  ['draft', IconPencil],
] as const;

type Mode = (typeof modes)[number][0];

const Modes = ({ mode, select }: { mode: Mode; select: (mode: Mode) => void }) => {
  const { t } = useTranslation(HOME_NS);

  return (
    <ToggleGroup<Mode>
      variant="pill"
      className="self-start"
      aria-label={t('mode')}
      value={[mode]}
      onValueChange={([next]) => {
        if (next) select(next);
      }}
    >
      {modes.map(([key, Icon]) => (
        <ToggleGroup.Item key={key} value={key}>
          <Icon aria-hidden />
          {t(key)}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup>
  );
};

const Greeting = ({ still }: { still: boolean }) => {
  const { t } = useTranslation(HOME_NS);
  const { now, greeting } = useGreeting();
  const format = useFormat();

  return (
    <header className="flex flex-col items-center text-center">
      {/* The ring meets the avatar's disk, which reaches 6px past the face. */}
      <div className="relative isolate rounded-full p-1.5">
        <span aria-hidden data-still={still || undefined} className="composer-halo" />
        <HaloAvatar size={56} winking={false} />
      </div>
      <p className="mt-6 text-xs font-semibold tracking-widest text-chart-700 uppercase dark:text-chart-200">
        {format.date(now, 'EEEE, MMMM d')}
      </p>
      <h1 className="agent-greeting mt-3 max-w-full font-semibold text-balance wrap-anywhere">
        {greeting}
      </h1>
      <p className="mt-4 text-lg text-chart-900/70 sm:text-xl dark:text-chart-100/70">
        {t('prompt')}
      </p>
    </header>
  );
};

const Starters = ({ send }: { send: (text: string) => void }) => {
  const { t } = useTranslation('assistant');

  return (
    <ul
      aria-label={t('empty.suggestions', 'Suggestions')}
      className="flex flex-wrap justify-center gap-2"
    >
      {GENERAL.map(([key, text, Icon], index) => (
        <li
          key={key}
          // A phone keeps two, so the composer and the latest chats share the first screen.
          className="animate-appear max-sm:nth-[n+3]:hidden"
          style={{ '--appear-delay': `${120 + index * 60}ms`, '--appear-y': '4px' }}
        >
          <button
            type="button"
            className="flex items-center gap-2 rounded-full border border-white/70 bg-white/45 px-3.5 py-1.5 text-sm text-chart-950/80 shadow-sm shadow-chart-700/5 backdrop-blur-xl transition duration-200 outline-none hover:-translate-y-px hover:bg-white/80 hover:text-chart-950 focus-visible:shadow-focus motion-reduce:transition-none motion-reduce:hover:translate-y-0 dark:border-white/10 dark:bg-chart-950/40 dark:text-chart-50/80 dark:hover:bg-chart-900/70 dark:hover:text-chart-50"
            onClick={() => send(t(key, text))}
          >
            <Icon aria-hidden className="size-4 text-chart-500 dark:text-chart-300" />
            {t(key, text)}
          </button>
        </li>
      ))}
    </ul>
  );
};

interface HomeProps {
  visible: boolean;
  dashboard: () => void;
  send: (message: ComposerMessage | string) => void;
}

/**
 * Home for a member who may chat with the assistant: a greeting under a moving erxes sky, the
 * composer, a few questions to start from and the latest chats. It stays mounted while the
 * dashboard shows, so a draft survives the visit.
 */
export const AgentHome = ({ visible, dashboard, send }: HomeProps) => {
  const { t } = useTranslation(HOME_NS);
  const model = useModelRun();
  const attachments = useAttachments();
  const [mode, setMode] = useState<Mode>('ask');
  const [writing, setWriting] = useState(false);
  const { animate } = useMemberAppearance();
  const ready = model.connected.isSuccess && !model.noKey;

  const { over, onDragOver, onDragLeave, onDrop } = useFileDrop(attachments.add, visible && ready);

  return (
    <div
      hidden={!visible}
      data-agent-home={visible || undefined}
      className="relative isolate h-full overflow-hidden bg-chart-50 dark:bg-chart-950"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {visible && (
        <Suspense fallback={null}>
          <Sky stirred={writing} />
        </Suspense>
      )}
      <div aria-hidden className="agent-veil pointer-events-none absolute inset-0 -z-10" />
      <DropOverlay shown={over} />
      <div className="styled-scroll h-full overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col items-center justify-center gap-10 px-4 py-12 sm:px-8 sm:py-16">
          <Greeting still={!animate} />
          <div className="flex w-full flex-col items-center gap-5">
            <QueryState query={model.connected}>
              {() =>
                model.noKey ? (
                  <div className="w-full rounded-2xl bg-card/90 backdrop-blur-xl">
                    <KeyNotice />
                  </div>
                ) : (
                  <div
                    className="group/halo relative isolate w-full rounded-3xl"
                    onFocus={() => setWriting(true)}
                    onBlur={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget)) setWriting(false);
                    }}
                  >
                    <span
                      aria-hidden
                      data-still={!animate || undefined}
                      className="composer-halo"
                    />
                    <Composer
                      open={visible}
                      roomy
                      model={model}
                      agentName={null}
                      busy={false}
                      block={null}
                      blockShown={false}
                      page={null}
                      attachments={attachments}
                      onHidePage={() => undefined}
                      onStop={() => undefined}
                      onSend={send}
                      placeholder={mode === 'ask' ? undefined : t(`${mode}-hint`)}
                      instruction={mode === 'ask' ? '' : t(`${mode}-prefix`) + '\n\n'}
                      modes={<Modes mode={mode} select={setMode} />}
                    />
                  </div>
                )
              }
            </QueryState>
            {ready && <Starters send={send} />}
          </div>
          <RecentChats dashboard={dashboard} />
        </div>
      </div>
    </div>
  );
};
