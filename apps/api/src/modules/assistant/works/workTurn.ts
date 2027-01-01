import type { InputSubmissionDraft } from '@earendil-works/pi-durable';
import { assistantWorks } from '@erxes/core-db';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { AgentToolCall } from '~/modules/agents/tool';
import { MEMBER_ENTRY } from '../names';
import { partsOfRun } from '../tools/workflowRun';

const TurnPart = z.object({
  type: z.literal('data-work'),
  data: z.object({ turnId: z.string() }),
});

/** The message that starts a turn of a work, with which turn it is. */
export const turnEntry = (
  text: string,
  turnId: string | undefined,
): InputSubmissionDraft['entry'] => ({
  kind: MEMBER_ENTRY,
  data: [
    { type: 'text', text },
    ...(turnId ? [{ type: 'data-work', data: { turnId } } satisfies z.input<typeof TurnPart>] : []),
  ],
});

/** The turn the current run was started for. */
export const turnOf = async (call: AgentToolCall) =>
  (await partsOfRun(call))
    .flatMap((part) => TurnPart.safeParse(part).data?.data.turnId ?? [])
    .at(-1);

/** The work while this turn has it: nobody answered it, sent it back or stopped it since. */
export const workingOn = (workId: string, turnId: string | undefined) =>
  and(
    eq(assistantWorks.id, workId),
    eq(assistantWorks.status, 'working'),
    turnId ? eq(assistantWorks.turnId, turnId) : isNull(assistantWorks.turnId),
  );
