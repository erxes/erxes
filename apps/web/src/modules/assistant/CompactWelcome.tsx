import { IconArrowUpRight, IconAt } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavApps } from '~/modules/navigation/apps';
import { HaloAvatar, KeyNotice } from './EmptyState';
import {
  PLAYBOOK_GROUPS,
  PLAYBOOK_MOVES,
  PLAYBOOK_TONES,
  type PlaybookGroup,
  type PlaybookItem,
  STUDIO_PLAYBOOKS,
} from './studioPlaybooks';

const MAX_SHOWN_APPS = 4;

/** Shows which real workspace apps this assistant can read, removing mystery for hesitant users. */
const ConnectedContext = () => {
  const { t } = useTranslation('assistant');
  const apps = useNavApps();
  const visible = apps.slice(0, MAX_SHOWN_APPS);
  const rest = apps.length - visible.length;

  return (
    <div className="flex flex-wrap items-center justify-center gap-1.5 text-2xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5 pr-0.5">
        <span aria-hidden className="size-1.5 rounded-full bg-success" />
        <span>{t('studio.connected', 'Reads your workspace')}</span>
      </span>
      {visible.map((app) => (
        <span
          key={app.id}
          className="inline-flex items-center gap-1 rounded-full border border-foreground/10 bg-foreground/[0.03] px-2 py-0.5 font-medium text-foreground/80 dark:bg-white/[0.04]"
        >
          <app.icon aria-hidden className="size-3 text-muted-foreground" />
          <span>{app.label}</span>
        </span>
      ))}
      {rest > 0 && (
        <span className="rounded-full border border-foreground/10 px-2 py-0.5 font-medium text-muted-foreground">
          +{rest}
        </span>
      )}
    </div>
  );
};

const PlaybookCard = ({
  item,
  onPick,
}: {
  item: PlaybookItem;
  onPick: (prompt: string) => void;
}) => {
  const { t } = useTranslation('assistant');
  const tone = PLAYBOOK_TONES[item.tone];
  const Glyph = item.icon;
  const title = t(item.titleKey, item.titleDefault);
  const prompt = t(item.promptKey, item.promptDefault);

  return (
    <button
      type="button"
      onClick={() => onPick(prompt)}
      style={{ '--card-accent': tone.accent }}
      className="home-playbook-card group flex size-full cursor-pointer flex-col gap-2.5 rounded-xl p-3 text-left outline-none focus-visible:shadow-focus"
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span
          className={cn(
            'inline-flex size-7 shrink-0 items-center justify-center rounded-lg',
            tone.iconBg,
          )}
        >
          <Glyph aria-hidden className={cn('size-3.5', PLAYBOOK_MOVES.get(Glyph))} />
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-2xs leading-tight font-medium',
              tone.badge,
            )}
          >
            {t(item.badgeKey, item.badgeDefault)}
          </span>
          <IconArrowUpRight
            aria-hidden
            className="size-3.5 text-muted-foreground opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100 motion-reduce:transition-none"
          />
        </span>
      </span>
      <span className="max-w-full truncate text-sm font-semibold text-foreground">{title}</span>
      <span className="-mt-2 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
        {t(item.descriptionKey, item.descriptionDefault)}
      </span>
    </button>
  );
};

const GroupTabs = ({
  active,
  onChange,
}: {
  active: PlaybookGroup;
  onChange: (group: PlaybookGroup) => void;
}) => {
  const { t } = useTranslation('assistant');

  return (
    <div
      role="tablist"
      aria-label={t('studio.categories', 'Task categories')}
      style={{ '--at': `${PLAYBOOK_GROUPS.findIndex(({ id }) => id === active) * 100}%` }}
      className="relative inline-grid grid-cols-3 rounded-full border border-foreground/8 bg-foreground/[0.035] p-0.5 dark:bg-white/[0.04]"
    >
      <span aria-hidden className="pointer-events-none absolute inset-0.5 grid grid-cols-3">
        <span className="translate-x-(--at) rounded-full bg-background shadow-xs transition-transform duration-300 ease-out-quint motion-reduce:transition-none dark:bg-white/12" />
      </span>
      {PLAYBOOK_GROUPS.map(({ id, labelKey, defaultLabel }) => {
        const selected = active === id;

        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(id)}
            className={cn(
              'relative cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors outline-none focus-visible:shadow-focus',
              selected ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t(labelKey, defaultLabel)}
          </button>
        );
      })}
    </div>
  );
};

/** A blank chat on Today: explains what the assistant can read and offers outcome-driven playbooks. */
export const CompactWelcome = ({
  noKey,
  winking,
  onPick,
  onWink,
}: {
  noKey: boolean;
  winking: boolean;
  onPick: (text: string) => void;
  onWink: (winking: boolean) => void;
}) => {
  const { t } = useTranslation('assistant');
  const [group, setGroup] = useState<PlaybookGroup>('start');
  const items = STUDIO_PLAYBOOKS.filter((item) => item.group === group);

  return (
    <div className="styled-scroll @container flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-3 pb-2 sm:px-6">
      <div className="m-auto flex w-full max-w-2xl flex-col items-center gap-4 py-1 text-center">
        <div className="flex flex-col items-center gap-2.5">
          <HaloAvatar size={46} winking={winking} />
          <div className="space-y-1">
            <h3 className="text-lg font-semibold tracking-tight text-foreground">
              {t('empty.title', 'How can I help?')}
            </h3>
            <p className="mx-auto max-w-md text-xs leading-relaxed text-muted-foreground">
              {t(
                'studio.subtitle',
                'Pick a ready-made task below or ask in plain language — runs with your permissions.',
              )}
            </p>
          </div>
          <ConnectedContext />
        </div>

        {noKey ? (
          <div className="w-full max-w-lg">
            <KeyNotice />
          </div>
        ) : (
          <div className="flex w-full flex-col items-center gap-3">
            <GroupTabs active={group} onChange={setGroup} />
            <ul
              key={group}
              className="grid w-full grid-cols-1 gap-2.5 @md:grid-cols-2"
              aria-label={t('empty.suggestions', 'Suggestions')}
              onPointerOver={() => onWink(true)}
              onPointerLeave={() => onWink(false)}
            >
              {items.map((item, at) => (
                <li key={item.id} style={{ '--step-index': at }} className="min-w-0 step-reveal">
                  <PlaybookCard item={item} onPick={onPick} />
                </li>
              ))}
            </ul>
            <p className="inline-flex items-center gap-1 text-2xs text-muted-foreground">
              <IconAt aria-hidden className="size-3 text-primary-text" />
              <span>
                {t('studio.mention-tip', 'Type @ below to link any customer, company, or product')}
              </span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
