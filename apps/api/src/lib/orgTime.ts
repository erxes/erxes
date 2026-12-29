import { TZDate } from '@date-fns/tz';
import { TimeZone } from '@erxes/core-contract';
import { type Db, organizations } from '@erxes/core-db';
import { type AnyColumn, sql } from 'drizzle-orm';

/** The ISO weekday of a JavaScript day (0 = Sunday): 1 = Monday … 7 = Sunday. */
const isoWeekday = (day: number) => ((day + 6) % 7) + 1;

const pad2 = (value: number) => String(value).padStart(2, '0');

/** A calendar date: month 1-12, weekday 1 = Monday … 7 = Sunday. */
export interface CalendarDate {
  year: number;
  month: number;
  day: number;
  weekday: number;
}

/** A valid IANA time zone from a request header (such as Cloudflare's `cf-timezone`), else undefined. */
export const headerTimeZone = (value: string | undefined): string | undefined => {
  const parsed = value ? TimeZone.safeParse(value) : null;

  return parsed?.success ? parsed.data : undefined;
};

/** The local runtime's IANA time zone, when valid. */
export const hostTimeZone = (): string | undefined => {
  try {
    return headerTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return undefined;
  }
};

/** The scope's organisation's time zone (`withOrg`): every schedule's wall clock and day. */
export const orgTimezone = async (client: Db) => {
  const [row] = await client
    .select({ timezone: organizations.timezone })
    .from(organizations)
    .limit(1);

  if (!row) throw new Error('no organisation in scope');

  return row.timezone;
};

/** The calendar date an instant falls on in a time zone. */
export const zonedDate = (instant: Date, timeZone: string): CalendarDate => {
  const local = new TZDate(instant, timeZone);

  return {
    year: local.getFullYear(),
    month: local.getMonth() + 1,
    day: local.getDate(),
    weekday: isoWeekday(local.getDay()),
  };
};

/** The date `days` after a date (negative: before), across months and years. */
export const addDays = (date: CalendarDate, days: number): CalendarDate => {
  const moved = new Date(Date.UTC(date.year, date.month - 1, date.day + days));

  return {
    year: moved.getUTCFullYear(),
    month: moved.getUTCMonth() + 1,
    day: moved.getUTCDate(),
    weekday: isoWeekday(moved.getUTCDay()),
  };
};

/** `YYYY-MM-DD`, as a date column holds it. */
export const isoDay = (date: CalendarDate) => `${date.year}-${pad2(date.month)}-${pad2(date.day)}`;

/** The day (`YYYY-MM-DD`) an instant falls on in a time zone. */
export const localDay = (timeZone: string, at = new Date()) => isoDay(zonedDate(at, timeZone));

/** The wall-clock time (`HH:mm`) an instant falls on in a time zone. */
export const localTime = (timeZone: string, at = new Date()) => {
  const local = new TZDate(at, timeZone);

  return `${pad2(local.getHours())}:${pad2(local.getMinutes())}`;
};

/** The wall-clock date and time (`YYYY-MM-DD HH:mm`) an instant falls on in a time zone. */
export const localDateTime = (timeZone: string, at = new Date()) =>
  `${localDay(timeZone, at)} ${localTime(timeZone, at)}`;

const WALL_CLOCK = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/;

/**
 * Parses a timestamp: values with an explicit offset or `Z` keep that instant; plain wall-clock
 * dates or date-times (`2026-12-30` or `2026-12-30T09:00`) are interpreted in `timeZone`.
 */
export const parseZonedDateTime = (raw: string, timeZone: string): Date => {
  const trimmed = raw.trim();
  const match = WALL_CLOCK.exec(trimmed);

  if (match) {
    const [, y, m, d, h = '0', min = '0', s = '0'] = match;

    return new Date(
      new TZDate(
        Number(y),
        Number(m) - 1,
        Number(d),
        Number(h),
        Number(min),
        Number(s),
        timeZone,
      ).getTime(),
    );
  }

  return new Date(Date.parse(trimmed));
};

/** The instant a wall-clock time on a date is in a time zone. */
export const zonedInstant = (timeZone: string, date: CalendarDate, hour = 0, minute = 0) =>
  new Date(new TZDate(date.year, date.month - 1, date.day, hour, minute, timeZone).getTime());

/** When the next day starts in a time zone: its next midnight. */
export const nextMidnight = (timeZone: string, after = new Date()) =>
  zonedInstant(timeZone, addDays(zonedDate(after, timeZone), 1));

/** SQL: the zone of the organisation in a row's `org_id` column, so each row reads its own. */
export const orgTimezoneSql = (orgId: AnyColumn) =>
  sql<string>`(select o.timezone from core_organizations o where o.id = ${orgId})`;

/** SQL: the day it is now for the organisation in a row's `org_id` column. */
export const orgTodaySql = (orgId: AnyColumn) =>
  sql<string>`(now() at time zone ${orgTimezoneSql(orgId)})::date`;

/** SQL: the midnight starting `day` (`YYYY-MM-DD`) plus `after` days, in a time zone. */
export const dayStartSql = (day: string, timeZone: string, after = 0) =>
  sql`((${day}::date + ${after}::int)::timestamp at time zone ${timeZone})`;
