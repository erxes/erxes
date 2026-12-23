import { AgentCardApi } from '@erxes/assistant-catalog';
import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import {
  AssistantAvatarBody,
  AssistantAvatarColor,
  AssistantAvatarExpression,
} from '@erxes/core-contract';
import { IconClockHour4 } from '@tabler/icons-react';
import { Badge, Button } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { AgentBloub, agentAppearance } from '../../AgentBloub';
import { optionalText, textOf } from './values';

const STATUSES = {
  active: { label: 'Active', variant: 'success', dot: 'scheduled' },
  working: { label: 'Working', variant: 'info', dot: 'working' },
  needs_you: { label: 'Needs you', variant: 'warning', dot: 'needs' },
  paused: { label: 'Paused', variant: 'secondary', dot: null },
  idle: { label: 'Idle', variant: 'secondary', dot: null },
} as const;

/** A "Next:" or "Next run" the model wrote before the time: the card says it itself. */
const NEXT = /^next\b(?!\s+(?:week|month|year)\b)(?:\s+run)?\s*[:\-–—]?\s*/i;

/** When it works: its schedule, and after it the next run. */
const Times = ({ schedule, nextRun }: { schedule?: string; nextRun?: string }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.agent' });
  const next = nextRun?.trim().replace(NEXT, '');

  if (!schedule && !next) return null;

  return (
    <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      <IconClockHour4 aria-hidden className="size-3.5 shrink-0" />
      {schedule && <span className="truncate">{schedule}</span>}
      {schedule && next && <span aria-hidden>·</span>}
      {next && (
        <span className="truncate text-foreground">
          {t('next-run', 'Next: {{when}}', { when: next })}
        </span>
      )}
    </p>
  );
};

export const AgentCard = createComponentImplementation(AgentCardApi, ({ props }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.agent' });
  const { agentId, threadId } = props;
  const role = optionalText(props.role);
  const status = props.status && STATUSES[props.status];

  return (
    <div className="flex w-full max-w-md min-w-0 flex-col gap-3 rounded-xl border bg-background p-4">
      <div className="flex min-w-0 items-start gap-3">
        <AgentBloub
          size="md"
          dot={status?.dot}
          appearance={agentAppearance({
            avatarBody: AssistantAvatarBody.safeParse(props.avatarBody).data,
            avatarColor: AssistantAvatarColor.safeParse(props.avatarColor).data,
            avatarExpression: AssistantAvatarExpression.safeParse(props.avatarExpression).data,
          })}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold">{textOf(props.name)}</span>
          {role && <span className="line-clamp-2 text-xs text-muted-foreground">{role}</span>}
        </div>
        {props.status && status && (
          <Badge variant={status.variant} className="shrink-0">
            {t(props.status, status.label)}
          </Badge>
        )}
      </div>
      <Times schedule={optionalText(props.schedule)} nextRun={optionalText(props.nextRun)} />
      <div className="flex flex-wrap gap-2 border-t pt-3">
        <Button
          size="sm"
          nativeButton={false}
          render={
            <Link to={threadId ? paths.assistantThread(threadId) : paths.aiTeam.of(agentId)} />
          }
        >
          {threadId ? t('open-chat', 'Open chat') : t('open-profile', 'Open profile')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          nativeButton={false}
          render={<Link to={paths.aiTeam.tab(agentId, 'workflows')} />}
        >
          {t('workflows', 'Workflows')}
        </Button>
      </div>
    </div>
  );
});
