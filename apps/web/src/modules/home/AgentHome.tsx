import {
  IconCalendarEvent,
  IconHistory,
  IconLayoutDashboard,
  IconPencil,
  IconSparkles,
} from '@tabler/icons-react';
import { Button, ToggleGroup } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { useGreeting } from '~/lib/useGreeting';
import { Composer, type ComposerMessage } from '~/modules/assistant/Composer';
import { useFileDrop } from '~/modules/assistant/useFileDrop';
import { DropOverlay } from '~/modules/assistant/ComposerAttachments';
import { HaloAvatar, KeyNotice } from '~/modules/assistant/EmptyState';
import { useAttachments } from '~/modules/assistant/useAttachments';
import { useModelRun } from '~/modules/assistant/useModelRun';
import { HOME_NS } from './i18n';
import { Silk } from './Silk';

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

interface HomeProps {
  visible: boolean;
  dashboard: () => void;
  send: (message: ComposerMessage) => void;
}

export const AgentHome = ({ visible, dashboard, send }: HomeProps) => {
  const { t } = useTranslation(HOME_NS);
  const { greeting } = useGreeting();
  const model = useModelRun();
  const attachments = useAttachments();
  const [mode, setMode] = useState<Mode>('ask');

  const { over, onDragOver, onDragLeave, onDrop } = useFileDrop(
    attachments.add,
    visible && model.connected.isSuccess && !model.noKey,
  );

  return (
    <div
      hidden={!visible}
      data-agent-home={visible || undefined}
      className="relative h-full isolate overflow-hidden bg-chart-50 dark:bg-background"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <Silk />
      <DropOverlay shown={over} />
      <div className="styled-scroll h-full overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col items-center justify-center px-4 py-10 sm:px-8">
          <HaloAvatar size={72} winking={false} />
          <h1 className="mt-6 mb-8 max-w-full text-center text-2xl font-semibold tracking-tight text-balance wrap-anywhere text-chart-900 dark:text-chart-50">
            {greeting}
          </h1>
          <QueryState query={model.connected}>
            {() =>
              model.noKey ? (
                <div className="rounded-xl bg-card">
                  <KeyNotice />
                </div>
              ) : (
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
              )
            }
          </QueryState>
          <div className="mt-4 flex flex-wrap justify-center gap-1 rounded-full bg-card/70 p-1 shadow-xs backdrop-blur-md dark:bg-chart-950/60">
            <Button variant="ghost" render={<Link to={paths.assistant} />}>
              <IconHistory />
              {t('chats')}
            </Button>
            <Button variant="ghost" onClick={dashboard}>
              <IconLayoutDashboard />
              {t('dashboard')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
