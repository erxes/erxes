import { section } from '@earendil-works/pi-durable';
import { assistantChanges, withOrg } from '@erxes/core-db';
import { and, desc, eq, inArray, isNotNull, or } from 'drizzle-orm';
import type { AgentScope } from '~/modules/agents/agent';

const SHOWN = 10;

const OUTCOME_SHOWN = 500;

const INTRO =
  'Changes people decided on in this chat, oldest first. Only one marked done happened. Never make one that was declined or undone again unless they ask for it.';

/** One that still waits is in the tool's answer: naming it here would send the section twice. */
const STATE = {
  approved: 'approved, and erxes runs it now',
  declined: 'declined, not done',
  done: 'approved and done by erxes',
  failed: 'approved, but it failed and was not done',
  undone: 'undone by the member',
};

type State = keyof typeof STATE;

const isSettled = (status: string): status is State => status in STATE;

/** What became of the changes the agent asked about, and what the member took back. */
export const changesSection = ({ orgId, key }: AgentScope) =>
  section('changes', async () => {
    const rows = await withOrg(orgId, (tx) =>
      tx
        .select()
        .from(assistantChanges)
        .where(
          and(
            eq(assistantChanges.threadId, key),
            or(
              eq(assistantChanges.status, 'undone'),
              and(
                isNotNull(assistantChanges.effect),
                inArray(assistantChanges.status, ['approved', 'declined', 'done', 'failed']),
              ),
            ),
          ),
        )
        .orderBy(desc(assistantChanges.createdAt), desc(assistantChanges.id))
        .limit(SHOWN),
    );

    if (!rows.length) return undefined;

    const lines = rows.toReversed().flatMap(({ title, summary, procedure, status, outcome }) => {
      const answer = outcome ? `: ${outcome.slice(0, OUTCOME_SHOWN)}` : '';

      return isSettled(status)
        ? [`- ${title ?? summary} (${procedure}): ${STATE[status]}${answer}`]
        : [];
    });

    return [INTRO, ...lines].join('\n');
  });
