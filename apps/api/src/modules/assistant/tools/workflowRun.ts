import type { EntryRecord } from '@earendil-works/pi-durable';
import { z } from 'zod';
import type { AgentToolCall } from '~/modules/agents/tool';

const StartedByWorkflow = z.object({
  data: z.array(z.looseObject({ type: z.string() })),
});

/** Whether an input entry was started by an AI workflow rather than a member in chat. */
export const isWorkflowEntry = (entry: Pick<EntryRecord, 'data'> | undefined) =>
  Boolean(
    entry &&
    StartedByWorkflow.safeParse(entry).data?.data.some((part) => part.type === 'data-automation'),
  );

/** Whether the current run was started by an AI workflow, with nobody there. */
export const startedByWorkflow = async (call: AgentToolCall) =>
  (await call.runInputs()).some(isWorkflowEntry);
