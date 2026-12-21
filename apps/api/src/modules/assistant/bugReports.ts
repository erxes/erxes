import { companies, customers, organizations, users, withOrg } from '@erxes/core-db';
import { eq, inArray, or, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { config } from '~/config';
import { fixedWindow } from '~/http/rateLimit';
import { sha256 } from '~/lib/crypto';
import { postOutbound } from '~/lib/outbound';
import { logger } from '~/logger';
import { jsonOf, refusal } from '~/modules/apiTools/results';
import { cleaner, sameWords } from './bugReportText';

const log = logger.child({ component: 'bug-reports' });

const DAY_SECONDS = 24 * 60 * 60;

const REPORTS_PER_MEMBER = 10;

export const BugReport = z.object({
  area: z
    .string()
    .trim()
    .min(3)
    .max(80)
    .describe('The erxes page or feature and what it was doing, such as "Customers: export"'),
  actual: z.string().trim().min(10).max(600).describe('What happened, with the error code if any'),
  expected: z.string().trim().max(300).optional().describe('What should have happened'),
  steps: z.string().trim().max(600).optional().describe('How to see it again, in general terms'),
});

export type BugReport = z.infer<typeof BugReport>;

interface Reporter {
  orgId: string;
  userId: string;
}

const CAPITALISED = /(?<![\p{L}\p{N}])\p{Lu}[\p{L}\p{M}\p{N}'’-]+/gu;

const NAMES_READ = 200;

type People = typeof customers | typeof users;

const people = (table: People) => ({
  firstName: table.firstName,
  middleName: table.middleName,
  lastName: table.lastName,
});

const written = (column: AnyPgColumn, words: string[]) => inArray(sql`lower(${column})`, words);

const named = (table: People, words: string[]) =>
  or(
    written(table.firstName, words),
    written(table.middleName, words),
    written(table.lastName, words),
  );

const knownNames = ({ orgId, userId }: Reporter, text: string) => {
  const words = [...new Set(text.match(CAPITALISED) ?? [])].map((word) => word.toLowerCase());

  return withOrg(orgId, async (tx) => {
    const organization = await tx
      .select({ name: organizations.name, subdomain: organizations.subdomain })
      .from(organizations)
      .limit(1);

    const members = await tx
      .select(people(users))
      .from(users)
      .where(or(eq(users.id, userId), named(users, words)))
      .limit(NAMES_READ);

    const contacts = await tx
      .selectDistinct(people(customers))
      .from(customers)
      .where(named(customers, words))
      .limit(NAMES_READ);

    const firms = await tx
      .select({ name: companies.primaryName })
      .from(companies)
      .where(sql`position(lower(${companies.primaryName}) in ${text.toLowerCase()}) > 0`)
      .limit(NAMES_READ);

    return [...organization, ...members, ...contacts, ...firms].flatMap((row) =>
      Object.values(row).flatMap((name) => name ?? []),
    );
  });
};

let limits: Record<'once' | 'daily', ReturnType<typeof fixedWindow>> | undefined;

const refusedBefore = async ({ orgId, userId }: Reporter, problem: string) => {
  limits ??= {
    once: fixedWindow({ windowSeconds: DAY_SECONDS, max: 1 }),
    daily: fixedWindow({ windowSeconds: DAY_SECONDS, max: REPORTS_PER_MEMBER }),
  };

  if ((await limits.once(`bug-report:${orgId}:${sha256(problem)}`)) !== null) {
    return refusal(
      'ALREADY_TRIED',
      'This same problem was already tried today, whether or not it arrived; nothing was sent now',
    );
  }

  if ((await limits.daily(`bug-reports:${orgId}:${userId}`)) !== null) {
    return refusal('TOO_MANY_REPORTS', 'This member’s reports for today are used up; nothing sent');
  }

  return null;
};

const Accepted = z.object({
  submissionId: z.string().min(1).max(100),
  customerId: z.string().nullable(),
});

const Coded = z.object({ code: z.string().max(40) });

const NOT_ACCEPTED = refusal(
  'REPORT_NOT_ACCEPTED',
  'erxes did not confirm the report. Do not send it again; the member can use Settings › Account › Bug report',
);

const cleaned = async (reporter: Reporter, { area, actual, expected, steps }: BugReport) => {
  const clean = cleaner(
    await knownNames(reporter, [area, actual, expected, steps].filter(Boolean).join('\n')),
  );

  return {
    area: clean(area),
    actual: clean(actual),
    expected: expected && clean(expected),
    steps: steps && clean(steps),
  };
};

const send = async (
  { endpoint, fields }: NonNullable<typeof config.bugReport>,
  reporter: Reporter,
  report: BugReport,
) => {
  const { area, actual, expected, steps } = await cleaned(reporter, report);
  const refused = await refusedBefore(reporter, `${sameWords(area)}\n${sameWords(actual)}`);

  if (refused) return refused;

  const { status, body } = await postOutbound(
    endpoint,
    JSON.stringify({
      answers: {
        [fields.area]: area,
        [fields.actual]: actual,
        ...(expected && { [fields.expected]: expected }),
        ...(steps && { [fields.steps]: steps }),
      },
    }),
    { 'content-type': 'application/json' },
    { timeoutMs: 10_000 },
  );

  const accepted = Accepted.safeParse(jsonOf(body));

  if (status !== 201 || !accepted.success) {
    log.warn({ org: reporter.orgId, status }, 'bug report not accepted');

    return NOT_ACCEPTED;
  }

  log.info({ org: reporter.orgId, submissionId: accepted.data.submissionId }, 'bug report sent');

  return { ok: true as const };
};

const reasonOf = (error: unknown) =>
  Coded.safeParse(error).data?.code ?? (error instanceof Error ? error.name : 'unknown');

export const sendBugReport = async (reporter: Reporter, report: BugReport) => {
  const form = config.bugReport;

  if (!form) return refusal('NOT_SET_UP', 'Bug reports are not set up here; nothing was sent');

  try {
    return await send(form, reporter, report);
  } catch (error) {
    log.warn({ org: reporter.orgId, reason: reasonOf(error) }, 'bug report not sent');

    return NOT_ACCEPTED;
  }
};
