import {
  type Icon,
  IconLock,
  IconMessageOff,
  IconPlugConnectedX,
  IconRobot,
} from '@tabler/icons-react';
import { Badge, Button, buttonVariants, cn } from 'erxes-ui';
import { Suspense } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';
import { AgentBloub } from './AgentBloub';
import type { ChatAgent } from './chatAgent';

const TILE = {
  sm: 'size-5 rounded-sm',
  md: 'size-8 rounded-md',
  lg: 'size-16 rounded-2xl',
};

const GLYPH = { sm: 'size-3', md: 'size-4', lg: 'size-8' };

const FACE = { sm: 'xs', md: 'sm', lg: 'xl' } as const;

/** A plugin agent's square icon tile, or the face of an agent made here. */
export const AgentTile = ({
  agent,
  size,
  className,
}: {
  agent: Pick<ChatAgent, 'icon' | 'face'>;
  size: keyof typeof TILE;
  className?: string;
}) => {
  if (agent.face) return <AgentBloub appearance={agent.face} size={FACE[size]} />;

  const Glyph = agent.icon ?? IconRobot;

  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center border bg-muted text-foreground',
        TILE[size],
        className,
      )}
    >
      <Glyph className={GLYPH[size]} />
    </span>
  );
};

/** The plugin's card on the conversation: left out when it fails to load or throws. */
const AgentCard = ({ agent, threadId }: { agent: ChatAgent; threadId: string | null }) => {
  const { Card } = agent;

  if (!Card) return null;

  return (
    <ErrorBoundary fallback={null} resetKeys={[agent.instance, threadId]}>
      <Suspense fallback={null}>
        <Card agentKey={agent.agentKey} instance={agent.instance} threadId={threadId} />
      </Suspense>
    </ErrorBoundary>
  );
};

/** Whose chat it is: the plugin's title, kept whole beside any title, however long. */
export const PluginBadge = ({ agent }: { agent: Pick<ChatAgent, 'pluginTitle'> }) => (
  <Badge variant="muted" size="sm" className="max-w-32 shrink-0">
    <span className="truncate">{agent.pluginTitle}</span>
  </Badge>
);

const AgentName = ({ agent }: { agent: ChatAgent }) => (
  <>
    <span className="min-w-0 truncate font-medium">{agent.name}</span>
    <PluginBadge agent={agent} />
  </>
);

/** Who the conversation is with and what it is about, pinned above the transcript. */
export const AgentBar = ({ agent, threadId }: { agent: ChatAgent; threadId: string | null }) => (
  <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 pt-3">
    <div className="flex min-w-0 items-center gap-2 text-sm">
      <AgentTile agent={agent} size="sm" />
      <AgentName agent={agent} />
    </div>
    <AgentCard agent={agent} threadId={threadId} />
  </div>
);

/** A blank chat with the agent: its tile, name, plugin, summary and card. */
export const AgentHero = ({ agent }: { agent: ChatAgent }) => (
  <div className="flex min-h-0 flex-1 flex-col items-center justify-end gap-4 overflow-y-auto px-4 pb-6 text-center">
    <AgentTile agent={agent} size="lg" />
    <div className="flex max-w-full flex-col items-center gap-2">
      <h2 className="line-clamp-2 text-2xl font-semibold tracking-tight break-words">
        {agent.name}
      </h2>
      <Badge variant="muted">{agent.pluginTitle}</Badge>
      {agent.summary && (
        <p className="line-clamp-4 max-w-md text-sm text-muted-foreground">{agent.summary}</p>
      )}
    </div>
    <div className="w-full max-w-3xl text-left">
      <AgentCard agent={agent} threadId={null} />
    </div>
  </div>
);

const AgentLine = ({
  agent,
  icon: Glyph,
  text,
  children,
}: {
  agent: ChatAgent;
  icon: Icon;
  text: string;
  children?: React.ReactNode;
}) => (
  <output className="mx-auto flex w-full max-w-3xl items-center gap-2 rounded-2xl border bg-muted px-3 py-2 text-sm text-muted-foreground">
    <AgentTile agent={agent} size="sm" />
    <Glyph aria-hidden className="size-4 shrink-0" />
    <span className="min-w-0 flex-1 truncate">{text}</span>
    {children}
  </output>
);

/** In place of the composer while the agent's plugin is off: the transcript stays readable. */
export const AgentOff = ({ agent }: { agent: ChatAgent }) => {
  const { t } = useTranslation('assistant');
  const canManage = useCan()('plugins.manage');

  return (
    <AgentLine
      agent={agent}
      icon={IconPlugConnectedX}
      text={t('agent.off', '{{name}} is off', { name: agent.name })}
    >
      {canManage && (
        <Link
          to={paths.settings.plugins}
          className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'shrink-0')}
        >
          {t('agent.plugins', 'Plugins')}
        </Link>
      )}
    </AgentLine>
  );
};

/** The agent's plugin refused this member here (`AGENT_REFUSED`): trying again won't help. */
export const AgentRefused = ({ agent }: { agent: ChatAgent }) => {
  const { t } = useTranslation('assistant');

  return (
    <AgentLine
      agent={agent}
      icon={IconLock}
      text={t('agent.refused', 'Not allowed for you here')}
    />
  );
};

/** The agent's plugin is down or answered badly (`AGENT_RUN_FAILED`). */
export const AgentDown = ({ agent, onRetry }: { agent: ChatAgent; onRetry: () => void }) => {
  const { t } = useTranslation('assistant');

  return (
    <AgentLine
      agent={agent}
      icon={IconMessageOff}
      text={t('agent.down', "{{name}} can't answer right now", { name: agent.name })}
    >
      <Button variant="outline" size="sm" className="shrink-0" onClick={onRetry}>
        {t('retry', 'Try again')}
      </Button>
    </AgentLine>
  );
};
