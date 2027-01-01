import { z } from 'zod';
import type { AgentToolCall } from '~/modules/agents/tool';

const Parts = z.object({ data: z.array(z.looseObject({ type: z.string() })) });

/** The parts of the messages the current run answers. */
export const partsOfRun = async (call: AgentToolCall) =>
  (await call.runInputs()).flatMap((entry) => Parts.safeParse(entry).data?.data ?? []);

/** Whether the current run was started by an AI workflow, with nobody there. */
export const startedByWorkflow = async (call: AgentToolCall) =>
  (await partsOfRun(call)).some(({ type }) => type === 'data-automation');
