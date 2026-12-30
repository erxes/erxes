import { AgentCardApi } from '@erxes/assistant-catalog';
import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import {
  AssistantAvatarBody,
  AssistantAvatarColor,
  AssistantAvatarExpression,
} from '@erxes/core-contract';
import { IconClockHour4 } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { AgentBloub, agentAppearance } from '../../AgentBloub';
import { optionalText, textOf } from './values';

const STATUSES = {
  active: {
    label: 'Active',
    pill: 'border-(--a2-good-border) bg-(--a2-good-soft) text-(--a2-good-ink)',
    dotColor: 'bg-(--a2-good)',
    aura: 'var(--a2-good-soft)',
    dot: 'scheduled',
  },
  working: {
    label: 'Working',
    pill: 'border-(--a2-info-border) bg-(--a2-info-soft) text-(--a2-info-ink)',
    dotColor: 'bg-(--a2-info)',
    aura: 'var(--a2-info-soft)',
    dot: 'working',
  },
  needs_you: {
    label: 'Needs you',
    pill: 'border-(--a2-warning-border) bg-(--a2-warning-soft) text-(--a2-warning-ink)',
    dotColor: 'bg-(--a2-warning)',
    aura: 'var(--a2-warning-soft)',
    dot: 'needs',
  },
  paused: {
    label: 'Paused',
    pill: 'border-(--a2-border) bg-(--a2-surface-sunk) text-(--a2-ink-muted)',
    dotColor: 'bg-(--a2-ink-subtle)',
    aura: 'transparent',
    dot: null,
  },
  idle: {
    label: 'Idle',
    pill: 'border-(--a2-border) bg-(--a2-surface-sunk) text-(--a2-ink-muted)',
    dotColor: 'bg-(--a2-ink-subtle)',
    aura: 'transparent',
    dot: null,
  },
} as const;

/** A "Next:" or "Next run" the model wrote before the time: the card says it itself. */
const NEXT = /^next\b(?!\s+(?:week|month|year)\b)(?:\s+run)?\s*[:\-–—]?\s*/i;

const Times = ({ schedule, nextRun }: { schedule?: string; nextRun?: string }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.agent' });
  const next = nextRun?.trim().replace(NEXT, '');

  if (!schedule && !next) return null;

  return (
    <p className="flex min-w-0 items-center gap-1.5 rounded-xl border border-(--a2-border) bg-(--a2-surface-sunk) px-3 py-2 text-xs text-(--a2-ink-muted)">
      <IconClockHour4 aria-hidden className="size-3.5 shrink-0 text-(--a2-accent-ink)" />
      {schedule && <span className="truncate">{schedule}</span>}
      {schedule && next && <span aria-hidden>·</span>}
      {next && (
        <span className="truncate font-semibold text-(--a2-ink)">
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
    <div
      style={{ '--a2-agent-aura': status?.aura ?? 'transparent' }}
      className="a2-agent-card flex min-w-64 flex-1 flex-col gap-3.5 p-5"
    >
      <div className="flex min-w-0 items-start gap-3.5">
        <AgentBloub
          size="md"
          dot={status?.dot}
          appearance={agentAppearance({
            avatarBody: AssistantAvatarBody.safeParse(props.avatarBody).data,
            avatarColor: AssistantAvatarColor.safeParse(props.avatarColor).data,
            avatarExpression: AssistantAvatarExpression.safeParse(props.avatarExpression).data,
          })}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-semibold tracking-tight text-(--a2-ink)">
            {textOf(props.name)}
          </span>
          {role && <span className="line-clamp-2 text-xs text-(--a2-ink-muted)">{role}</span>}
        </div>
        {props.status && status && (
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-3xs font-semibold',
              status.pill,
            )}
          >
            <span aria-hidden className={cn('size-1.5 rounded-full', status.dotColor)} />
            {t(props.status, status.label)}
          </span>
        )}
      </div>
      <Times schedule={optionalText(props.schedule)} nextRun={optionalText(props.nextRun)} />
      <div className="flex flex-wrap gap-2 pt-0.5">
        <Link
          to={threadId ? paths.assistantThread(threadId) : paths.aiTeam.of(agentId)}
          className="a2-btn a2-btn-primary a2-btn-sm"
        >
          {threadId ? t('open-chat', 'Open chat') : t('open-profile', 'Open profile')}
        </Link>
        <Link
          to={paths.aiTeam.tab(agentId, 'workflows')}
          className="a2-btn a2-btn-default a2-btn-sm"
        >
          {t('workflows', 'Workflows')}
        </Link>
      </div>
    </div>
  );
});
