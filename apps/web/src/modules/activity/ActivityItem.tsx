import type { Activity } from '@erxes/core-contract';
import {
  IconArrowsJoin,
  IconBeach,
  IconBriefcase,
  IconCalendarEvent,
  IconCash,
  IconChecklist,
  IconCreditCard,
  IconFileText,
  IconGift,
  IconHeartHandshake,
  IconHistory,
  IconLink,
  IconLinkOff,
  IconMail,
  IconMessage,
  IconPackage,
  IconPencil,
  IconPhoneCall,
  IconPlug,
  IconPlus,
  IconProgress,
  IconReceipt,
  IconRobot,
  IconShoppingCart,
  IconStar,
  IconTag,
  IconTicket,
  IconTruck,
  IconUserCheck,
  IconUsers,
  type Icon,
} from '@tabler/icons-react';
import { Badge, cn, Skeleton, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { Lookups } from '~/components/ChangeList';
import { useActorLabel } from './useActorLabel';
import { usePluginText, usePluginTitle } from '~/modules/plugins/pluginText';
import { usePluginRecordType } from '~/modules/plugins/usePluginRecordType';
import type { ReactNode } from 'react';
import { readWroteIn, verbOf } from './activityData';
import { LinkedRecord, Sentence, SentenceLine } from './ActivitySentence';
import { EntryChanges } from './EntryChanges';
import { NoteItem } from './NoteEntry';
import { When } from './timelineTime';
import { Reactions } from './TimelineExtras';
import { useActivityTypes } from './useActivities';

const ICONS: Record<string, Icon> = {
  created: IconPlus,
  updated: IconPencil,
  tagged: IconTag,
  merged: IconArrowsJoin,
  company_linked: IconLink,
  customer_linked: IconLink,
  company_unlinked: IconLinkOff,
  customer_unlinked: IconLinkOff,
  lead: IconProgress,
  wrote_in: IconMessage,
};

/**
 * Icons plugins may name for their entry types (`activityTypes[].icon` in the
 * manifest). A fixed set: importing every icon by name would bloat the app.
 */
const PLUGIN_ICONS: Record<string, Icon> = {
  IconBeach,
  IconBriefcase,
  IconCalendarEvent,
  IconCash,
  IconChecklist,
  IconCreditCard,
  IconFileText,
  IconGift,
  IconHeartHandshake,
  IconMail,
  IconMessage,
  IconPackage,
  IconPhoneCall,
  IconReceipt,
  IconShoppingCart,
  IconStar,
  IconTicket,
  IconTruck,
  IconUserCheck,
  IconUsers,
};

/** Until the team is known, a placeholder rather than "A team member". */
const isNamed = (activity: Activity, lookups: Lookups) =>
  activity.actorType !== 'user' ||
  !activity.actorId ||
  Boolean(activity.actorName) ||
  lookups.members.size > 0;

/** Plugin entries: who, and the plugin's label for the type, in the member's language. */
const PluginMeta = ({
  activity,
  actor,
  label,
}: {
  activity: Activity;
  actor: string;
  label?: string;
}) => {
  const pluginTitle = usePluginTitle();
  const text = usePluginText();

  return (
    <>
      {activity.actorType === 'user' && (
        <span className="inline-flex items-center gap-1">
          {activity.actorKind === 'bot' && <IconRobot className="size-3" aria-label="Bot" />}
          {actor}
        </span>
      )}
      <Badge variant="secondary" size="sm">
        {pluginTitle(activity.source)}
        {label ? ` · ${text(activity.source, label)}` : ''}
      </Badge>
    </>
  );
};

const AgentBadge = ({ activity }: { activity: Activity }) => {
  const { t } = useTranslation('common', { keyPrefix: 'activity' });

  return (
    <Badge variant="info" title={activity.agentKeyName ?? undefined}>
      {t('agent', 'AI employee')}
    </Badge>
  );
};

/** Everything but notes: one line (marker, sentence, time), and details below when there are any. */
const EventItem = ({
  activity,
  lookups,
  actor,
  onRelated,
  rail,
  own,
}: {
  activity: Activity;
  lookups: Lookups;
  actor: string;
  onRelated: ReactNode;
  rail: ReactNode;
  /** The entry is about the record whose timeline this is: Open would open it again. */
  own: boolean;
}) => {
  const catalog = useActivityTypes();
  const plugin = activity.source !== 'core';
  const look = plugin ? catalog.data?.types.find((item) => item.type === activity.type) : undefined;

  const ItemIcon = plugin
    ? (look?.icon && PLUGIN_ICONS[look.icon]) || IconPlug
    : (ICONS[verbOf(activity)] ?? IconHistory);

  const wroteIn = activity.type === 'customer.wrote_in' ? readWroteIn(activity) : null;

  return (
    <li className="relative flex gap-3 pb-4">
      {rail}
      <span
        className={cn(
          'relative z-1 flex size-6 shrink-0 items-center justify-center rounded-full border bg-background ring-4 ring-background',
          look?.color ? 'text-(--activity-color)' : 'text-muted-foreground',
        )}
        style={{ '--activity-color': look?.color ?? undefined }}
      >
        <ItemIcon className="size-3" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-6 text-muted-foreground [&_.font-medium]:text-foreground">
          {isNamed(activity, lookups) ? (
            <Sentence activity={activity} actor={actor} lookups={lookups} />
          ) : (
            <Skeleton className="mt-1 inline-block h-3.5 w-48" />
          )}
          {activity.agentKeyId && (
            <span className="ml-2">
              <AgentBadge activity={activity} />
            </span>
          )}
          {onRelated}
          <When iso={activity.occurredAt} className="ml-2" />
        </p>
        <EntryChanges activity={activity} lookups={lookups} />
        {wroteIn && <p className="mt-1 text-sm leading-6 whitespace-pre-line">{wroteIn.message}</p>}
        {(plugin || (activity.link && !own)) && (
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {plugin && <PluginMeta activity={activity} actor={actor} label={look?.label} />}
            {activity.link && !own && <OpenLink activity={activity} link={activity.link} />}
          </div>
        )}
        {Object.keys(activity.reactions).length > 0 && (
          <div className="mt-1 flex">
            <Reactions activity={activity} />
          </div>
        )}
      </div>
    </li>
  );
};

/** The record an entry is about, as the side panel names it: `sales.deal` → `sales:deal`. */
const entityRecord = ({ entityType, entityId }: Activity) => {
  if (!entityType || !entityId) return null;

  const core = entityType === 'customer' || entityType === 'company';

  return {
    core,
    contentType: core ? `core:${entityType}` : entityType.replace('.', ':'),
    contentId: entityId,
  };
};

/**
 * "Open": the record the entry is about, in the side panel beside the timeline; its link's page
 * when the panel can't show that record.
 */
const OpenLink = ({ activity, link }: { activity: Activity; link: string }) => {
  const { t } = useTranslation('common', { keyPrefix: 'activity' });
  const record = entityRecord(activity);
  const { entry } = usePluginRecordType(record?.contentType ?? '');
  const { open, canOpen } = useOpenRecord();

  if (record && (record.core || entry) && canOpen) {
    return (
      <button
        type="button"
        className="text-primary-text hover:underline"
        onClick={() => open({ contentType: record.contentType, contentId: record.contentId })}
      >
        {t('open', 'Open')}
      </button>
    );
  }

  return (
    <Link to={link} className="text-primary-text hover:underline">
      {t('open', 'Open')}
    </Link>
  );
};

/** One timeline entry: a note, or a change, link, tag or plugin event. */
export const ActivityItem = ({
  activity,
  lookups,
  last,
  pageTarget,
  pinnedList = false,
}: {
  activity: Activity;
  lookups: Lookups;
  last: boolean;
  /** Shown under "Pinned", away from its day: the time says the date too. */
  pinnedList?: boolean;
  /** The record whose timeline this is; entries of related records say whose they are. */
  pageTarget: { type: string; id: string };
}) => {
  const actorLabel = useActorLabel();

  const actor =
    activity.actorName ?? actorLabel(activity.actorType, activity.actorId, lookups.members);

  const { note } = activity;
  const related = activity.targetType !== pageTarget.type || activity.targetId !== pageTarget.id;

  const onRelated = related && (
    <span className="text-muted-foreground">
      {' '}
      <SentenceLine
        name="on-record"
        components={{ record: <LinkedRecord type={activity.targetType} id={activity.targetId} /> }}
      />
    </span>
  );

  // The line joining the markers: from under this one to the next.
  const rail = !last && (
    <span
      className="absolute top-7 bottom-0 left-3 w-px -translate-x-1/2 bg-border"
      aria-hidden="true"
    />
  );

  if (note) {
    return (
      <NoteItem
        activity={activity}
        note={note}
        lookups={lookups}
        actor={actor}
        rail={rail}
        withDate={pinnedList && note.pinnedAt !== null}
        heading={
          <>
            {isNamed(activity, lookups) ? (
              <span className="truncate font-medium">{actor}</span>
            ) : (
              <Skeleton className="h-3.5 w-24" />
            )}
            {(activity.actorKind === 'agent' || activity.agentKeyId) && (
              <AgentBadge activity={activity} />
            )}
            {onRelated}
          </>
        }
      />
    );
  }

  return (
    <EventItem
      activity={activity}
      lookups={lookups}
      actor={actor}
      onRelated={onRelated}
      rail={rail}
      own={activity.entityType === pageTarget.type && activity.entityId === pageTarget.id}
    />
  );
};
