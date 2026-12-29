import { messageOf } from '@erxes/core-contract/client';
import { Badge, Button, cn, useFormat } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { inZone } from '~/lib/timeZones';
import { EditableAgentBloub } from '~/modules/assistant/AgentBloub';
import { useEmployeeState } from '~/modules/assistant/works/useEmployeeState';
import { useCan, useSession } from '~/modules/auth/session';
import { AgentOptions } from './AgentOptions';
import type { SavedAgent } from './savedAgent';

const STATE_TONES = { needs: 'warning', working: 'default', scheduled: 'success' } as const;

/** Its face, name, what it does now and when it works next. */
const Identity = ({ saved }: { saved: SavedAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const format = useFormat();
  const manages = useCan()('assistant.manage');
  const { timezone } = useSession().organization;
  const { dot, nextRunAt, loading, error } = useEmployeeState()(saved.userId ?? '');

  const states = {
    needs: t('state-needs', 'Needs you'),
    working: t('state-working', 'Working'),
    scheduled: t('state-scheduled', 'Scheduled'),
  };

  return (
    <header className="-ms-2 flex items-center gap-2">
      <EditableAgentBloub agent={saved} canManage={manages} size="xl" />
      <div className="min-w-0 space-y-1.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{saved.name}</h1>
          {saved.inTeam && (dot || (!loading && !error)) && (
            <Badge variant={dot ? STATE_TONES[dot] : 'muted'}>
              {dot ? states[dot] : t('state-ready', 'Ready')}
            </Badge>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {saved.inTeam
            ? t('summary-role', 'Works for the whole team')
            : t('mode-customers', 'Customer agent')}
          {nextRunAt && (
            <>
              {' · '}
              {t('workflows.next', 'Next: {{when}}', {
                when: format.dateTime(inZone(nextRunAt, timezone)),
              })}
            </>
          )}
        </p>
        {saved.inTeam && error && (
          <p role="alert" className="text-xs text-destructive-text">
            {messageOf(error)}
          </p>
        )}
      </div>
    </header>
  );
};

/** A brief longer than this folds, so the settings under it stay in view. */
const SHOWN = { letters: 480, lines: 6 };

const Brief = ({ text }: { text: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const [open, setOpen] = useState(false);
  const long = text.length > SHOWN.letters || text.split('\n').length > SHOWN.lines;

  return (
    <section className="space-y-2">
      <h2 className="text-sm font-medium text-muted-foreground">{t('its-job', 'What it does')}</h2>
      <p
        className={cn(
          'text-base leading-relaxed whitespace-pre-wrap',
          long && !open && 'line-clamp-6',
        )}
      >
        {text}
      </p>
      {long && (
        <Button variant="ghost" size="sm" tone="muted" onClick={() => setOpen(!open)}>
          {open ? t('show-less', 'Show less') : t('show-more', 'Show more')}
        </Button>
      )}
    </section>
  );
};

/** Who it is, its job, and what it runs on and may do. */
export const AgentAbout = ({ saved }: { saved: SavedAgent }) => (
  <div className="flex flex-col gap-7">
    <Identity saved={saved} />
    {saved.instructions.trim() && <Brief text={saved.instructions} />}
    <AgentOptions saved={saved} />
  </div>
);
